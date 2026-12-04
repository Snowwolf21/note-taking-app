import type { Note } from '@prisma/client';
import { notePreview } from '@/lib/note-preview';
import { safeParseTags } from '@/lib/utils';

type StoredNote = Pick<
  Note,
  'id' | 'title' | 'content' | 'tags' | 'isArchived' | 'isDraft' | 'deletedAt' | 'createdAt' | 'updatedAt'
>;

/**
 * A note as the API returns it. Fields are listed one by one, so a new column is never sent by accident.
 * userId and guestId stay out: guestId is the guest's session cookie, which page scripts must not be able to read.
 */
export function toNoteResponse(note: StoredNote, tags: string[] = safeParseTags(note.tags)) {
  return {
    id: note.id,
    title: note.title,
    content: note.content,
    tags,
    isArchived: note.isArchived,
    isDraft: note.isDraft,
    deletedAt: note.deletedAt,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
  };
}

/** A note in a list: a short preview stands in for the full text, which the editor loads on its own. */
export function toNoteSummary(note: StoredNote) {
  const { content, ...summary } = toNoteResponse(note);
  return { ...summary, preview: notePreview(content) };
}
