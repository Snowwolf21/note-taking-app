import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { getNoteOwner, ownsNote } from '@/lib/note-ownership';
import { safeParseTags } from '@/lib/utils';
import { logger } from '@/lib/logger';
import { createErrorResponse } from '@/lib/api-response';

// ─── Zod Schemas ─────────────────────────────────────────────────────────────

const UpdateNoteSchema = z.object({
  title: z.string().max(200, 'Title must be 200 characters or fewer').optional(),
  content: z.string().max(50_000, 'Content must be 50,000 characters or fewer').optional(),
  tags: z.array(z.string().max(50)).max(20).optional(),
  isArchived: z.boolean().optional(),
  isDraft: z.boolean().optional(),
});

const ArchiveNoteSchema = z.object({
  isArchived: z.boolean({ message: 'isArchived must be a boolean' }),
});


export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const requestId = req.headers.get('x-request-id') || undefined;

  try {
    const { id } = await params;
    const log = logger.child({ module: 'api/v1/notes/[id]', requestId, noteId: id });
    const currentUser = await getCurrentUser();
    const owner = await getNoteOwner(currentUser);

    const note = await db.note.findUnique({
      where: { id },
    });

    if (!note) {
      return createErrorResponse('Note not found', 404, requestId);
    }

    if (!ownsNote(note, owner)) {
      return createErrorResponse('Forbidden', 403, requestId);
    }

    if (note.isDraft && !currentUser) {
      return createErrorResponse('Sign in to access drafts', 401, requestId);
    }

    return NextResponse.json({
      note: {
        ...note,
        tags: safeParseTags(note.tags),
      },
    }, {
      headers: requestId ? { 'x-request-id': requestId } : undefined,
    });
  } catch (error) {
    logger.error('Error fetching note', error, { requestId });
    return createErrorResponse('Internal server error', 500, requestId);
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const requestId = req.headers.get('x-request-id') || undefined;

  try {
    const { id } = await params;
    const log = logger.child({ module: 'api/v1/notes/[id]', requestId, noteId: id });
    const currentUser = await getCurrentUser();
    const owner = await getNoteOwner(currentUser);
    const body = await req.json();
    const parsed = UpdateNoteSchema.safeParse(body);
    if (!parsed.success) {
      return createErrorResponse(parsed.error.issues[0].message, 400, requestId);
    }
    const { title, content, tags, isArchived, isDraft } = parsed.data;

    const txResult = await db.$transaction(async (tx) => {
      const existing = await tx.note.findUnique({ where: { id } });
      if (!existing) {
        return { error: 'Note not found', status: 404 } as const;
      }

      if (!ownsNote(existing, owner)) {
        return { error: 'Forbidden', status: 403 } as const;
      }

      if ((existing.isDraft || isDraft === true) && !currentUser) {
        return { error: 'Sign in to save drafts', status: 401 } as const;
      }

      const nextTitle = title ?? existing.title;
      const nextContent = content ?? existing.content;
      const nextIsDraft = isDraft ?? existing.isDraft;
      if (!nextIsDraft && (!nextTitle.trim() || !nextContent.trim())) {
        return {
          error: 'A title and content are required to publish a note.',
          status: 400,
        } as const;
      }

      const note = await tx.note.update({
        where: { id },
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
      note: {
        ...txResult.note,
        tags: tags ?? safeParseTags(txResult.note.tags),
      },
    }, {
      headers: requestId ? { 'x-request-id': requestId } : undefined,
    });
  } catch (error) {
    logger.error('Error updating note', error, { requestId });
    return createErrorResponse('Internal server error', 500, requestId);
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const requestId = req.headers.get('x-request-id') || undefined;

  try {
    const { id } = await params;
    const log = logger.child({ module: 'api/v1/notes/[id]', requestId, noteId: id });
    const currentUser = await getCurrentUser();
    const owner = await getNoteOwner(currentUser);
    const body = await req.json();

    const parsed = ArchiveNoteSchema.safeParse(body);
    if (!parsed.success) {
      return createErrorResponse(parsed.error.issues[0].message, 400, requestId);
    }
    const { isArchived } = parsed.data;

    const txResult = await db.$transaction(async (tx) => {
      const existing = await tx.note.findUnique({ where: { id } });
      if (!existing) {
        return { error: 'Note not found', status: 404 } as const;
      }

      if (!ownsNote(existing, owner)) {
        return { error: 'Forbidden', status: 403 } as const;
      }

      if (existing.isDraft) {
        return { error: 'Drafts cannot be archived', status: 400 } as const;
      }

      const note = await tx.note.update({
        where: { id },
        data: { isArchived: Boolean(isArchived) },
      });

      return { note, status: 200 } as const;
    });

    if ('error' in txResult && txResult.error) {
      return createErrorResponse(txResult.error, txResult.status, requestId);
    }

    log.info('Note archive state toggled', { isArchived });

    return NextResponse.json({
      note: {
        ...txResult.note,
        tags: safeParseTags(txResult.note.tags),
      },
    }, {
      headers: requestId ? { 'x-request-id': requestId } : undefined,
    });
  } catch (error) {
    logger.error('Error toggling archive', error, { requestId });
    return createErrorResponse('Internal server error', 500, requestId);
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const requestId = req.headers.get('x-request-id') || undefined;

  try {
    const { id } = await params;
    const log = logger.child({ module: 'api/v1/notes/[id]', requestId, noteId: id });
    const currentUser = await getCurrentUser();
    const owner = await getNoteOwner(currentUser);

    const txResult = await db.$transaction(async (tx) => {
      const existing = await tx.note.findUnique({ where: { id } });
      if (!existing) {
        return { error: 'Note not found', status: 404 } as const;
      }

      if (!ownsNote(existing, owner)) {
        return { error: 'Forbidden', status: 403 } as const;
      }

      if (existing.isDraft && !currentUser) {
        return { error: 'Sign in to delete drafts', status: 401 } as const;
      }

      await tx.note.delete({ where: { id } });
      return { success: true, status: 200 } as const;
    });

    if ('error' in txResult && txResult.error) {
      return createErrorResponse(txResult.error, txResult.status, requestId);
    }

    log.info('Note deleted');

    return NextResponse.json({ success: true }, {
      headers: requestId ? { 'x-request-id': requestId } : undefined,
    });
  } catch (error) {
    logger.error('Error deleting note', error, { requestId });
    return createErrorResponse('Internal server error', 500, requestId);
  }
}
