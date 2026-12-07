import type { QueryClient } from '@tanstack/react-query';
import type { NotesView } from '@/lib/note-url';
import type { NoteItem, NoteSummary } from '@/components/NoteList';

/** The browser's calls to the notes API (/api/notes). */

export interface NoteCounts {
  all: number;
  archived: number;
  drafts: number;
  trash: number;
}

export interface NotePagination {
  total: number;
  limit: number;
  hasMore: boolean;
  nextCursor: string | null;
  page: number | null;
}

export interface FetchNotesResponse {
  notes: NoteSummary[];
  counts: NoteCounts;
  pagination: NotePagination;
}

export async function fetchNotes(
  activeView: NotesView,
  activeTag: string | null,
  searchQuery: string,
  cursor?: string | null,
  limit: number = 20,
): Promise<FetchNotesResponse> {
  const params = new URLSearchParams();
  if (activeView === 'archived') params.set('archived', 'true');
  if (activeView === 'drafts' || activeView === 'trash') params.set('view', activeView);
  if (activeTag) params.set('tag', activeTag);
  if (searchQuery) params.set('search', searchQuery);
  if (cursor) params.set('cursor', cursor);
  if (limit) params.set('limit', String(limit));

  const res = await fetch(`/api/notes?${params.toString()}`);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Failed to fetch notes');
  }
  return {
    notes: (data.notes || []) as NoteSummary[],
    counts: (data.counts || { all: 0, archived: 0, drafts: 0, trash: 0 }) as NoteCounts,
    pagination: (data.pagination || {
      total: (data.notes || []).length,
      limit,
      hasMore: false,
      nextCursor: null,
      page: 1,
    }) as NotePagination,
  };
}

/** Omitted isArchived/isDraft keep their stored value, so editing never changes a note's status. */
export type SaveNotePayload = {
  id?: string;
  title: string;
  content: string;
  tags: string[];
  isArchived?: boolean;
  isDraft?: boolean;
};

export async function persistNote(payload: SaveNotePayload): Promise<NoteItem> {
  const url = payload.id ? `/api/notes/${payload.id}` : '/api/notes';
  const method = payload.id ? 'PUT' : 'POST';

  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Failed to save note');
  return data.note as NoteItem;
}

export async function archiveNote(id: string, isArchived: boolean): Promise<void> {
  const res = await fetch(`/api/notes/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ isArchived }),
  });
  if (!res.ok) throw new Error('Failed to archive note');
}

/** Moves a note to the trash, or removes one that is already there for good. */
export async function deleteNote({ id, permanent }: { id: string; permanent?: boolean }): Promise<void> {
  const res = await fetch(`/api/notes/${id}${permanent ? '?permanent=true' : ''}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete note');
}

export async function restoreNote(id: string): Promise<NoteItem> {
  const res = await fetch(`/api/notes/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ restore: true }),
  });
  if (!res.ok) throw new Error('Failed to restore note');
  return (await res.json()).note as NoteItem;
}

/**
 * Reloads note lists after something was added. A first load already in flight would otherwise be
 * reused even though it was answered before the change.
 */
export async function refreshNoteLists(queryClient: QueryClient) {
  await queryClient.cancelQueries({ queryKey: ['notes'] });
  await queryClient.invalidateQueries({ queryKey: ['notes'] });
}

export class NoteNotFoundError extends Error {}

export async function fetchNote(id: string): Promise<NoteItem> {
  const res = await fetch(`/api/notes/${encodeURIComponent(id)}`);
  // Another owner's note is reported like a missing one.
  if (res.status === 404 || res.status === 403 || res.status === 401) throw new NoteNotFoundError();
  if (!res.ok) throw new Error('Failed to load note');
  return (await res.json()).note as NoteItem;
}
