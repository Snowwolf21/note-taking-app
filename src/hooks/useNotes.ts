import { useCallback, useMemo } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query';
import { useAppStore } from '@/store/useAppStore';
import type { NotesView } from '@/lib/note-url';
import type { NoteItem, NoteSummary } from '@/components/NoteList';
import { notePreview } from '@/lib/note-preview';
import { toast } from '@/store/useToastStore';

// ─── API helpers ─────────────────────────────────────────────────────────────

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

interface FetchNotesResponse {
  notes: NoteSummary[];
  counts: NoteCounts;
  pagination: NotePagination;
}

async function fetchNotes(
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

async function persistNote(payload: SaveNotePayload): Promise<NoteItem> {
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

async function archiveNote(id: string, isArchived: boolean): Promise<void> {
  const res = await fetch(`/api/notes/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ isArchived }),
  });
  if (!res.ok) throw new Error('Failed to archive note');
}

/** Moves a note to the trash, or removes one that is already there for good. */
async function deleteNote({ id, permanent }: { id: string; permanent?: boolean }): Promise<void> {
  const res = await fetch(`/api/notes/${id}${permanent ? '?permanent=true' : ''}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete note');
}

async function restoreNote(id: string): Promise<NoteItem> {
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

async function fetchNote(id: string): Promise<NoteItem> {
  const res = await fetch(`/api/notes/${encodeURIComponent(id)}`);
  // Another owner's note is reported like a missing one.
  if (res.status === 404 || res.status === 403 || res.status === 401) throw new NoteNotFoundError();
  if (!res.ok) throw new Error('Failed to load note');
  return (await res.json()).note as NoteItem;
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useNotes({
  activeView,
  activeTag,
  searchQuery,
  selectedNoteId,
  enabled = true,
  limit = 50,
}: {
  activeView: NotesView;
  activeTag: string | null;
  searchQuery: string;
  selectedNoteId: string | null;
  enabled?: boolean;
  limit?: number;
}) {
  const queryClient = useQueryClient();

  const noteOwnerKey = useAppStore((s) => s.user?.id ?? 'guest');

  const queryKey = ['notes', noteOwnerKey, activeView, activeTag, searchQuery] as const;

  // ── Fetch with Infinite Query ─────────────────────────────────────────────
  const {
    data,
    isLoading,
    isFetching,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    isError,
    error,
    refetch,
  } = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) =>
      fetchNotes(activeView, activeTag, searchQuery.trim(), pageParam, limit),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage?.pagination?.nextCursor ?? undefined,
    enabled,
  });

  const notes = useMemo(
    () => data?.pages.flatMap((page) => page.notes) ?? [],
    [data],
  );

  // ── Selected note ─────────────────────────────────────────────────────────
  // The list only carries previews, so the open note is always loaded by itself.
  const noteQuery = useQuery({
    queryKey: ['note', noteOwnerKey, selectedNoteId],
    queryFn: () => fetchNote(selectedNoteId!),
    enabled: enabled && Boolean(selectedNoteId),
    retry: (failures, queryError) => !(queryError instanceof NoteNotFoundError) && failures < 1,
  });
  const selectedNote = noteQuery.data ?? null;

  const rememberNote = useCallback(
    (note: NoteItem) => queryClient.setQueryData(['note', noteOwnerKey, note.id], note),
    [noteOwnerKey, queryClient],
  );

  const counts = data?.pages[0]?.counts ?? { all: 0, archived: 0, drafts: 0, trash: 0 };
  const pagination = data?.pages[data.pages.length - 1]?.pagination ?? {
    total: notes.length,
    limit,
    hasMore: false,
    nextCursor: null,
    page: 1,
  };

  const invalidate = useCallback(
    () => queryClient.invalidateQueries({ queryKey: ['notes'] }),
    [queryClient],
  );
  const clearCachedNotes = useCallback(
    () => {
      queryClient.removeQueries({ queryKey: ['notes'] });
      queryClient.removeQueries({ queryKey: ['note'] });
    },
    [queryClient],
  );
  const retryFetch = useCallback(() => refetch(), [refetch]);

  // ── Mutations with Optimistic Updates ───────────────────────────────────────
  const { mutateAsync: saveNoteMutation } = useMutation({
    mutationFn: persistNote,
    onMutate: async (payload) => {
      if (!payload.id) return {};
      await queryClient.cancelQueries({ queryKey: ['notes'] });
      const previousData = queryClient.getQueryData(queryKey);

      queryClient.setQueriesData<InfiniteData<FetchNotesResponse>>({ queryKey: ['notes'] }, (old) => {
        if (!old?.pages) return old;
        return {
          ...old,
          pages: old.pages.map((page) => ({
            ...page,
            notes: page.notes.map((n: NoteSummary) =>
              n.id === payload.id
                ? {
                    ...n,
                    title: payload.title,
                    preview: notePreview(payload.content),
                    tags: payload.tags,
                    isArchived: payload.isArchived ?? n.isArchived,
                    isDraft: payload.isDraft ?? n.isDraft,
                    updatedAt: new Date().toISOString(),
                  }
                : n
            ),
          })),
        };
      });

      return { previousData };
    },
    onError: (_err, _vars, context) => {
      if (context?.previousData) {
        queryClient.setQueryData(queryKey, context.previousData);
      }
    },
    onSuccess: (savedNote, payload) => {
      rememberNote(savedNote);
      // An autosaved edit is already in the cache; refetching on every pause in typing is wasteful.
      const changesList = !payload.id || payload.isDraft !== undefined || payload.isArchived !== undefined;
      if (changesList) void refreshNoteLists(queryClient);
      else void queryClient.invalidateQueries({ queryKey: ['notes'], refetchType: 'none' });
    },
  });

  const { mutateAsync: archiveToggle } = useMutation({
    mutationFn: ({ id, isArchived }: { id: string; isArchived: boolean }) =>
      archiveNote(id, isArchived),
    onMutate: async ({ id, isArchived }) => {
      queryClient.setQueryData(['note', noteOwnerKey, id], (old: NoteItem | undefined) =>
        old && { ...old, isArchived });
      await queryClient.cancelQueries({ queryKey: ['notes'] });
      const previousData = queryClient.getQueryData(queryKey);

      queryClient.setQueriesData<InfiniteData<FetchNotesResponse>>({ queryKey: ['notes'] }, (old) => {
        if (!old?.pages) return old;
        return {
          ...old,
          pages: old.pages.map((page) => ({
            ...page,
            notes: page.notes.map((n: NoteSummary) =>
              n.id === id ? { ...n, isArchived } : n
            ),
          })),
        };
      });

      return { previousData };
    },
    onError: (_err, _vars, context) => {
      if (context?.previousData) {
        queryClient.setQueryData(queryKey, context.previousData);
      }
      toast.error('Could not update archive status');
    },
    onSettled: invalidate,
  });

  const { mutateAsync: removeNote } = useMutation({
    mutationFn: deleteNote,
    onMutate: async ({ id }) => {
      await queryClient.cancelQueries({ queryKey: ['notes'] });
      const previousData = queryClient.getQueryData(queryKey);

      queryClient.setQueriesData<InfiniteData<FetchNotesResponse>>({ queryKey: ['notes'] }, (old) => {
        if (!old?.pages) return old;
        return {
          ...old,
          pages: old.pages.map((page) => ({
            ...page,
            notes: page.notes.filter((n: NoteSummary) => n.id !== id),
          })),
        };
      });

      return { previousData };
    },
    onError: (_err, _vars, context) => {
      if (context?.previousData) {
        queryClient.setQueryData(queryKey, context.previousData);
      }
      toast.error('Could not delete note');
    },
    onSuccess: (_result, { id, permanent }) => {
      const noteKey = ['note', noteOwnerKey, id];
      // A note deleted forever no longer exists, so nothing may keep its id.
      if (permanent) queryClient.removeQueries({ queryKey: noteKey, exact: true });
      // A cached copy must not open in the editor as if the note were still there.
      else queryClient.setQueryData(noteKey, (old: NoteItem | undefined) => old && { ...old, deletedAt: new Date().toISOString() });
    },
    onSettled: invalidate,
  });

  const { mutateAsync: restoreFromTrash } = useMutation({
    mutationFn: restoreNote,
    onSuccess: (note) => {
      rememberNote(note);
      void refreshNoteLists(queryClient);
    },
    onError: () => toast.error('Could not restore note'),
  });

  return {
    notes,
    selectedNote,
    selectedNoteError: selectedNote ? null : noteQuery.error,
    retrySelectedNote: noteQuery.refetch,
    counts,
    pagination,
    isLoading,
    isFetching,
    isFetchingNextPage,
    hasNextPage: Boolean(hasNextPage),
    fetchNextPage,
    loadError: isError ? (error instanceof Error ? error.message : 'Failed to fetch notes') : null,
    retryFetch,
    saveNote: saveNoteMutation,
    archiveToggle,
    deleteNote: removeNote,
    restoreNote: restoreFromTrash,
    clearCachedNotes,
  };
}
