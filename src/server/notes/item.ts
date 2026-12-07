import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { getCurrentUser, type UserSession } from '@/lib/auth';
import { getNoteOwner, ownedNoteWhere } from '@/lib/note-ownership';
import { toNoteResponse } from '@/lib/note-response';
import { logger } from '@/lib/logger';
import { createErrorResponse, unexpectedErrorResponse } from '@/lib/api-response';
import { readJsonObject } from '@/lib/api-request';
import { limitNoteWrite } from './limits';

/** One note: GET reads it, PUT edits it, PATCH archives or restores it, DELETE trashes or removes it. */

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

/** A reason a change was refused inside its transaction. */
const refuse = (error: string, status: number) => ({ error, status }) as const;

interface NoteRequest {
  req: Request;
  id: string;
  requestId?: string;
  currentUser: UserSession | null;
  owner: Awaited<ReturnType<typeof getNoteOwner>>;
  log: ReturnType<typeof logger.child>;
}

/**
 * The steps every handler shares: find who owns the request, apply the write limit to changes, and turn an
 * unexpected failure into a logged 500. Someone else's note is always reported exactly like a missing one.
 */
function noteHandler(failure: string, isChange: boolean, work: (request: NoteRequest) => Promise<Response>) {
  return async (req: Request, { params }: { params: Promise<{ id: string }> }) => {
    const requestId = req.headers.get('x-request-id') || undefined;
    try {
      const { id } = await params;
      const log = logger.child({ module: 'api/notes/[id]', requestId, noteId: id });
      const currentUser = await getCurrentUser();
      const owner = await getNoteOwner(currentUser);
      if (isChange) {
        const limited = await limitNoteWrite(req, owner, 'change', requestId);
        if (limited) return limited;
      }
      return await work({ req, id, requestId, currentUser, owner, log });
    } catch (error) {
      logger.error(failure, error, { requestId });
      return unexpectedErrorResponse(error, 'Internal server error', requestId);
    }
  };
}

const respond = (body: object, requestId?: string) =>
  NextResponse.json(body, { headers: requestId ? { 'x-request-id': requestId } : undefined });

/** Reads and checks the JSON body; a bad one is answered with 400. */
async function readBody<T>(req: Request, schema: z.ZodType<T>, requestId?: string): Promise<{ response: Response } | { data: T }> {
  const read = await readJsonObject(req, requestId);
  if (!read.ok) return { response: read.response };
  const parsed = schema.safeParse(read.body);
  if (!parsed.success) return { response: createErrorResponse(parsed.error.issues[0].message, 400, requestId) };
  return { data: parsed.data };
}

export const GET = noteHandler('Error fetching note', false, async ({ id, requestId, currentUser, owner }) => {
  const note = await db.note.findFirst({ where: ownedNoteWhere(id, owner) });
  if (!note) return createErrorResponse(NOT_FOUND, 404, requestId);
  if (note.isDraft && !currentUser) return createErrorResponse('Sign in to access drafts', 401, requestId);
  return respond({ note: toNoteResponse(note) }, requestId);
});

export const PUT = noteHandler('Error updating note', true, async ({ req, id, requestId, currentUser, owner, log }) => {
  const body = await readBody(req, UpdateNoteSchema, requestId);
  if ('response' in body) return body.response;
  const { title, content, tags, isArchived, isDraft } = body.data;

  const result = await db.$transaction(async (tx) => {
    const existing = await tx.note.findFirst({ where: ownedNoteWhere(id, owner) });
    if (!existing) return refuse(NOT_FOUND, 404);
    if (existing.deletedAt) return refuse(IN_TRASH_ERROR, 409);
    if ((existing.isDraft || isDraft === true) && !currentUser) return refuse('Sign in to save drafts', 401);

    const nextIsDraft = isDraft ?? existing.isDraft;
    const note = await tx.note.update({
      where: ownedNoteWhere(id, owner),
      data: {
        title: (title ?? existing.title).trim(),
        content: (content ?? existing.content).trim(),
        ...(tags !== undefined ? { tags: JSON.stringify(tags) } : {}),
        isArchived: nextIsDraft ? false : (isArchived ?? existing.isArchived),
        isDraft: nextIsDraft,
      },
    });
    return { note };
  });
  if ('error' in result) return createErrorResponse(result.error, result.status, requestId);

  log.info('Note updated', { isDraft: result.note.isDraft });
  return respond({ note: toNoteResponse(result.note, tags) }, requestId);
});

export const PATCH = noteHandler('Error changing note status', true, async ({ req, id, requestId, owner, log }) => {
  const body = await readBody(req, PatchNoteSchema, requestId);
  if ('response' in body) return body.response;
  const change = body.data;

  const result = await db.$transaction(async (tx) => {
    const existing = await tx.note.findFirst({ where: ownedNoteWhere(id, owner) });
    if (!existing) return refuse(NOT_FOUND, 404);
    if ('restore' in change) {
      // Keep the last edit date, so the note returns to its old place in the list.
      return { note: await tx.note.update({ where: ownedNoteWhere(id, owner), data: { deletedAt: null, updatedAt: existing.updatedAt } }) };
    }
    if (existing.deletedAt) return refuse(IN_TRASH_ERROR, 409);
    if (existing.isDraft) return refuse('Drafts cannot be archived', 400);
    return { note: await tx.note.update({ where: ownedNoteWhere(id, owner), data: { isArchived: change.isArchived } }) };
  });
  if ('error' in result) return createErrorResponse(result.error, result.status, requestId);

  log.info('Note status changed', change);
  return respond({ note: toNoteResponse(result.note) }, requestId);
});

/** Moves a note to the trash. `?permanent=true` removes a note that is already there for good. */
export const DELETE = noteHandler('Error deleting note', true, async ({ req, id, requestId, currentUser, owner, log }) => {
  const permanent = new URL(req.url).searchParams.get('permanent') === 'true';

  const result = await db.$transaction(async (tx) => {
    const existing = await tx.note.findFirst({ where: ownedNoteWhere(id, owner) });
    if (!existing) return refuse(NOT_FOUND, 404);
    if (existing.isDraft && !currentUser) return refuse('Sign in to delete drafts', 401);
    if (permanent) {
      if (!existing.deletedAt) return refuse('Move the note to the trash first', 409);
      await tx.note.delete({ where: ownedNoteWhere(id, owner) });
    } else if (!existing.deletedAt) {
      await tx.note.update({ where: ownedNoteWhere(id, owner), data: { deletedAt: new Date(), updatedAt: existing.updatedAt } });
    }
    return { success: true };
  });
  if ('error' in result) return createErrorResponse(result.error, result.status, requestId);

  log.info(permanent ? 'Note deleted forever' : 'Note moved to trash');
  return respond({ success: true }, requestId);
});
