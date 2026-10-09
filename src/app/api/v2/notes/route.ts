import { GET as getNotesV1, POST as createNoteV1 } from '../../v1/notes/route';
import { formatV2NoteResponse } from '@/lib/note-api-version';

export async function GET(request: Request) {
  return formatV2NoteResponse(await getNotesV1(request), 'collection');
}

export async function POST(request: Request) {
  return formatV2NoteResponse(await createNoteV1(request), 'single');
}
