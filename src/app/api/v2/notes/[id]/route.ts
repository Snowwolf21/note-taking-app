import {
  GET as getNoteV1,
  PUT as updateNoteV1,
  PATCH as updateArchiveV1,
  DELETE as deleteNoteV1,
} from '../../../v1/notes/[id]/route';
import { formatV2NoteResponse } from '@/lib/note-api-version';

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(request: Request, context: RouteContext) {
  return formatV2NoteResponse(await getNoteV1(request, context), 'single');
}

export async function PUT(request: Request, context: RouteContext) {
  return formatV2NoteResponse(await updateNoteV1(request, context), 'single');
}

export async function PATCH(request: Request, context: RouteContext) {
  return formatV2NoteResponse(await updateArchiveV1(request, context), 'single');
}

export async function DELETE(request: Request, context: RouteContext) {
  return deleteNoteV1(request, context);
}
