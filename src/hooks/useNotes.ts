import { useCallback, useMemo } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useAppStore } from '@/store/useAppStore';
import type { NotesView } from '@/lib/note-url';
import type { NoteItem, NoteSummary } from '@/components/NoteList';
import { notePreview } from '@/lib/note-preview';
import { toast } from '@/store/useToastStore';
import {
  archiveNote, deleteNote, fetchNote, fetchNotes, NoteNotFoundError, persistNote, refreshNoteLists, restoreNote,
  type FetchNotesResponse,
} from '@/lib/notes-api';

export {
  NoteNotFoundError, refreshNoteLists,
  type NoteCounts, type NotePagination, type SaveNotePayload,
} from '@/lib/notes-api';

const NO_COUNTS = { all: 0, archived: 0, drafts: 0, trash: 0 };

/**
 * The notes of one view (with search and tag filter), loaded page by page, plus the open note loaded in full.
 * Changes show in the list at once and are rolled back if the server refuses them.
 */
export function useNotes({ activeView, activeTag, searchQuery, selectedNoteId, enabled = true, limit = 50 }: {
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

  const { data, isLoading, isFetching, isFetchingNextPage, hasNextPage, fetchNextPage, isError, error, refetch } = useInfiniteQuery({
    queryKey,
    queryFn: ({ pageParam }) => fetchNotes(activeView, activeTag, searchQuery.trim(), pageParam, limit),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage?.pagination?.nextCursor ?? undefined,
    enabled,
  });
  const notes = useMemo(() => data?.pages.flatMap((page) => page.notes) ?? [], [data]);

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
  const counts = data?.pages[0]?.counts ?? NO_COUNTS;
  const pagination = data?.pages[data.pages.length - 1]?.pagination ??
    { total: notes.length, limit, hasMore: false, nextCursor: null, page: 1 };

  const invalidate = useCallback(() => queryClient.invalidateQueries({ queryKey: ['notes'] }), [queryClient]);
  const clearCachedNotes = useCallback(() => {
    queryClient.removeQueries({ queryKey: ['notes'] });
    queryClient.removeQueries({ queryKey: ['note'] });
  }, [queryClient]);
  const retryFetch = useCallback(() => refetch(), [refetch]);

  /** Changes every cached list at once; returns this list as it was, to roll back to. */
  const updateCachedLists = async (change: (notes: NoteSummary[]) => NoteSummary[]) => {
    await queryClient.cancelQueries({ queryKey: ['notes'] });
    const previousData = queryClient.getQueryData(queryKey);
    queryClient.setQueriesData<InfiniteData<FetchNotesResponse>>({ queryKey: ['notes'] }, (old) =>
      old?.pages ? { ...old, pages: old.pages.map((page) => ({ ...page, notes: change(page.notes) })) } : old);
    return { previousData };
  };
  const rollBack = (context: { previousData?: unknown } | undefined) => {
    if (context?.previousData) queryClient.setQueryData(queryKey, context.previousData);
  };
  const updateOne = (id: string | undefined, update: (note: NoteSummary) => NoteSummary) =>
    updateCachedLists((list) => list.map((note) => (note.id === id ? update(note) : note)));

  const { mutateAsync: saveNote } = useMutation({
    mutationFn: persistNote,
    onMutate: async (payload) => {
      if (!payload.id) return {};
      return updateOne(payload.id, (note) => ({
        ...note,
        title: payload.title,
        preview: notePreview(payload.content),
        tags: payload.tags,
        isArchived: payload.isArchived ?? note.isArchived,
        isDraft: payload.isDraft ?? note.isDraft,
        updatedAt: new Date().toISOString(),
      }));
    },
    onError: (_err, _vars, context) => rollBack(context),
    onSuccess: (savedNote, payload) => {
      rememberNote(savedNote);
      // An autosaved edit is already in the cache; refetching on every pause in typing is wasteful.
      const changesList = !payload.id || payload.isDraft !== undefined || payload.isArchived !== undefined;
      if (changesList) void refreshNoteLists(queryClient);
      else void queryClient.invalidateQueries({ queryKey: ['notes'], refetchType: 'none' });
    },
  });

  const { mutateAsync: archiveToggle } = useMutation({
    mutationFn: ({ id, isArchived }: { id: string; isArchived: boolean }) => archiveNote(id, isArchived),
    onMutate: async ({ id, isArchived }) => {
      queryClient.setQueryData(['note', noteOwnerKey, id], (old: NoteItem | undefined) => old && { ...old, isArchived });
      return updateOne(id, (note) => ({ ...note, isArchived }));
    },
    onError: (_err, _vars, context) => {
      rollBack(context);
      toast.error('Could not update archive status');
    },
    onSettled: invalidate,
  });

  const { mutateAsync: removeNote } = useMutation({
    mutationFn: deleteNote,
    onMutate: ({ id }) => updateCachedLists((list) => list.filter((note) => note.id !== id)),
    onError: (_err, _vars, context) => {
      rollBack(context);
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
    saveNote,
    archiveToggle,
    deleteNote: removeNote,
    restoreNote: restoreFromTrash,
    clearCachedNotes,
  };
}
