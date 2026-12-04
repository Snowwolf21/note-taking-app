import {
  GET as getNote,
  PUT as updateNote,
  PATCH as changeNoteStatus,
  DELETE as deleteNote,
} from '@/server/notes/item';
import { formatV2NoteResponse } from '@/lib/note-api-version';

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  return formatV2NoteResponse(await getNote(request, context), 'single');
}

export async function PUT(request: Request, context: RouteContext) {
  return formatV2NoteResponse(await updateNote(request, context), 'single');
}

export async function PATCH(request: Request, context: RouteContext) {
  return formatV2NoteResponse(await changeNoteStatus(request, context), 'single');
}

export async function DELETE(request: Request, context: RouteContext) {
  return deleteNote(request, context);
}
