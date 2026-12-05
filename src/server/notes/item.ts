import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { getNoteOwner, ownedNoteWhere } from '@/lib/note-ownership';
import { toNoteResponse } from '@/lib/note-response';
import { logger } from '@/lib/logger';
import { createErrorResponse, unexpectedErrorResponse } from '@/lib/api-response';
import { readJsonObject } from '@/lib/api-request';
import { limitNoteWrite } from './limits';

// ─── Zod Schemas ─────────────────────────────────────────────────────────────

const UpdateNoteSchema = z.object({
  title: z.string().max(200, 'Title must be 200 characters or fewer').optional(),
  content: z.string().max(50_000, 'Content must be 50,000 characters or fewer').optional(),
  tags: z.array(z.string().max(50)).max(20).optional(),
  isArchived: z.boolean().optional(),
  isDraft: z.boolean().optional(),
});

const PatchNoteSchema = z.union([
  z.object({ restore: z.literal(true) }),
  z.object({ isArchived: z.boolean() }),
], { message: 'Send either isArchived (boolean) or restore: true' });

const NOT_FOUND = 'Note not found';
const IN_TRASH_ERROR = 'This note is in the trash. Restore it to make changes.';


export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const requestId = req.headers.get('x-request-id') || undefined;

  try {
    const { id } = await params;
    const log = logger.child({ module: 'api/notes/[id]', requestId, noteId: id });
    const currentUser = await getCurrentUser();
    const owner = await getNoteOwner(currentUser);

    const note = await db.note.findFirst({ where: ownedNoteWhere(id, owner) });

    // Someone else's note is reported exactly like a missing one, so ids reveal nothing.
    if (!note) {
      return createErrorResponse(NOT_FOUND, 404, requestId);
    }

    if (note.isDraft && !currentUser) {
      return createErrorResponse('Sign in to access drafts', 401, requestId);
    }

    return NextResponse.json({
      note: toNoteResponse(note),
    }, {
      headers: requestId ? { 'x-request-id': requestId } : undefined,
    });
  } catch (error) {
    logger.error('Error fetching note', error, { requestId });
    return unexpectedErrorResponse(error, 'Internal server error', requestId);
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const requestId = req.headers.get('x-request-id') || undefined;

  try {
    const { id } = await params;
    const log = logger.child({ module: 'api/notes/[id]', requestId, noteId: id });
    const currentUser = await getCurrentUser();
    const owner = await getNoteOwner(currentUser);
    const limited = await limitNoteWrite(req, owner, 'change', requestId);
    if (limited) return limited;
    const read = await readJsonObject(req, requestId);
    if (!read.ok) return read.response;
    const parsed = UpdateNoteSchema.safeParse(read.body);
    if (!parsed.success) {
      return createErrorResponse(parsed.error.issues[0].message, 400, requestId);
    }
    const { title, content, tags, isArchived, isDraft } = parsed.data;

    const txResult = await db.$transaction(async (tx) => {
      const existing = await tx.note.findFirst({ where: ownedNoteWhere(id, owner) });
      if (!existing) {
        return { error: NOT_FOUND, status: 404 } as const;
      }

      if (existing.deletedAt) {
        return { error: IN_TRASH_ERROR, status: 409 } as const;
      }

      if ((existing.isDraft || isDraft === true) && !currentUser) {
        return { error: 'Sign in to save drafts', status: 401 } as const;
      }

      const nextTitle = title ?? existing.title;
      const nextContent = content ?? existing.content;
      const nextIsDraft = isDraft ?? existing.isDraft;
      const note = await tx.note.update({
        where: ownedNoteWhere(id, owner),
        data: {
          title: nextTitle.trim(),
          content: nextContent.trim(),
          ...(tags !== undefined ? { tags: JSON.stringify(tags) } : {}),
          isArchived: nextIsDraft ? false : (isArchived ?? existing.isArchived),
          isDraft: nextIsDraft,
        },
      });

      return { note, status: 200 } as const;
    });

    if ('error' in txResult && txResult.error) {
      return createErrorResponse(txResult.error, txResult.status, requestId);
    }

    log.info('Note updated', { isDraft: txResult.note.isDraft });

    return NextResponse.json({
      note: toNoteResponse(txResult.note, tags),
    }, {
      headers: requestId ? { 'x-request-id': requestId } : undefined,
    });
  } catch (error) {
    logger.error('Error updating note', error, { requestId });
    return unexpectedErrorResponse(error, 'Internal server error', requestId);
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const requestId = req.headers.get('x-request-id') || undefined;

  try {
    const { id } = await params;
    const log = logger.child({ module: 'api/notes/[id]', requestId, noteId: id });
    const currentUser = await getCurrentUser();
    const owner = await getNoteOwner(currentUser);
    const limited = await limitNoteWrite(req, owner, 'change', requestId);
    if (limited) return limited;
    const read = await readJsonObject(req, requestId);
    if (!read.ok) return read.response;

    const parsed = PatchNoteSchema.safeParse(read.body);
    if (!parsed.success) {
      return createErrorResponse(parsed.error.issues[0].message, 400, requestId);
    }
    const change = parsed.data;

    const txResult = await db.$transaction(async (tx) => {
      const existing = await tx.note.findFirst({ where: ownedNoteWhere(id, owner) });
      if (!existing) {
        return { error: NOT_FOUND, status: 404 } as const;
      }

      if ('restore' in change) {
        const note = await tx.note.update({
          where: ownedNoteWhere(id, owner),
          // Keep the last edit date, so the note returns to its old place in the list.
          data: { deletedAt: null, updatedAt: existing.updatedAt },
        });
        return { note, status: 200 } as const;
      }

      if (existing.deletedAt) {
        return { error: IN_TRASH_ERROR, status: 409 } as const;
      }

      if (existing.isDraft) {
        return { error: 'Drafts cannot be archived', status: 400 } as const;
      }

      const note = await tx.note.update({
        where: ownedNoteWhere(id, owner),
        data: { isArchived: change.isArchived },
      });

      return { note, status: 200 } as const;
    });

    if ('error' in txResult && txResult.error) {
      return createErrorResponse(txResult.error, txResult.status, requestId);
    }

    log.info('Note status changed', change);

    return NextResponse.json({
      note: toNoteResponse(txResult.note),
    }, {
      headers: requestId ? { 'x-request-id': requestId } : undefined,
    });
  } catch (error) {
    logger.error('Error changing note status', error, { requestId });
    return unexpectedErrorResponse(error, 'Internal server error', requestId);
  }
}

/** Moves a note to the trash. `?permanent=true` removes a note that is already there for good. */
export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const requestId = req.headers.get('x-request-id') || undefined;

  try {
    const { id } = await params;
    const log = logger.child({ module: 'api/notes/[id]', requestId, noteId: id });
    const currentUser = await getCurrentUser();
    const owner = await getNoteOwner(currentUser);
    const limited = await limitNoteWrite(req, owner, 'change', requestId);
    if (limited) return limited;
    const permanent = new URL(req.url).searchParams.get('permanent') === 'true';

    const txResult = await db.$transaction(async (tx) => {
      const existing = await tx.note.findFirst({ where: ownedNoteWhere(id, owner) });
      if (!existing) {
        return { error: NOT_FOUND, status: 404 } as const;
      }

      if (existing.isDraft && !currentUser) {
        return { error: 'Sign in to delete drafts', status: 401 } as const;
      }

      if (permanent) {
        if (!existing.deletedAt) {
          return { error: 'Move the note to the trash first', status: 409 } as const;
        }
        await tx.note.delete({ where: ownedNoteWhere(id, owner) });
      } else if (!existing.deletedAt) {
        await tx.note.update({
          where: ownedNoteWhere(id, owner),
          data: { deletedAt: new Date(), updatedAt: existing.updatedAt },
        });
      }
      return { success: true, status: 200 } as const;
    });

    if ('error' in txResult && txResult.error) {
      return createErrorResponse(txResult.error, txResult.status, requestId);
    }

    log.info(permanent ? 'Note deleted forever' : 'Note moved to trash');

    return NextResponse.json({ success: true }, {
      headers: requestId ? { 'x-request-id': requestId } : undefined,
    });
  } catch (error) {
    logger.error('Error deleting note', error, { requestId });
    return unexpectedErrorResponse(error, 'Internal server error', requestId);
  }
}
