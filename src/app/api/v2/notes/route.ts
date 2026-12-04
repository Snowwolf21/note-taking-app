import { GET as listNotes, POST as createNote } from '@/server/notes/collection';
import { formatV2NoteResponse } from '@/lib/note-api-version';

export async function GET(request: Request) {
  return formatV2NoteResponse(await listNotes(request), 'collection');
}

export async function POST(request: Request) {
  return formatV2NoteResponse(await createNote(request), 'single');
}
