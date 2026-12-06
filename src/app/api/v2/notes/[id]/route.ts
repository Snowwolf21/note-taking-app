import {
  GET as getNote,
  PUT as updateNote,
  PATCH as changeNoteStatus,
  DELETE as deleteNote,
} from '@/server/notes/item';
import { formatV2NoteResponse } from '@/lib/note-api-version';
import { withRequestContext } from '@/lib/request-context';

type RouteContext = { params: Promise<{ id: string }> };

async function handleGET(request: Request, context: RouteContext) {
  return formatV2NoteResponse(await getNote(request, context), 'single');
}

async function handlePUT(request: Request, context: RouteContext) {
  return formatV2NoteResponse(await updateNote(request, context), 'single');
}

async function handlePATCH(request: Request, context: RouteContext) {
  return formatV2NoteResponse(await changeNoteStatus(request, context), 'single');
}

async function handleDELETE(request: Request, context: RouteContext) {
  return deleteNote(request, context);
}

export const GET = withRequestContext(handleGET);
export const PUT = withRequestContext(handlePUT);
export const PATCH = withRequestContext(handlePATCH);
export const DELETE = withRequestContext(handleDELETE);
