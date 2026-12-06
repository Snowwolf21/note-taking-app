import { GET as listNotes, POST as createNote } from '@/server/notes/collection';
import { formatV2NoteResponse } from '@/lib/note-api-version';
import { withRequestContext } from '@/lib/request-context';

async function handleGET(request: Request) {
  return formatV2NoteResponse(await listNotes(request), 'collection');
}

async function handlePOST(request: Request) {
  return formatV2NoteResponse(await createNote(request), 'single');
}

export const GET = withRequestContext(handleGET);
export const POST = withRequestContext(handlePOST);
