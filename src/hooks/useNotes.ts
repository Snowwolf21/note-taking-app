import { useCallback, useMemo } from 'react';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useAppStore, type NotesView } from '@/store/useAppStore';
import type { NoteItem } from '@/components/NoteList';
import { toast } from '@/store/useToastStore';

// ─── API helpers ─────────────────────────────────────────────────────────────

export interface NoteCounts {
  all: number;
  archived: number;
  drafts: number;
}

export interface NotePagination {
  total: number;
  limit: number;
  hasMore: boolean;
  nextCursor: string | null;
  page: number | null;
}

interface FetchNotesResponse {
  notes: NoteItem[];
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
  if (activeView === 'drafts') params.set('view', 'drafts');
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
    notes: (data.notes || []) as NoteItem[],
    counts: (data.counts || { all: 0, archived: 0, drafts: 0 }) as NoteCounts,
    pagination: (data.pagination || {
      total: (data.notes || []).length,
      limit,
      hasMore: false,
      nextCursor: null,
      page: 1,
    }) as NotePagination,
  };
}

type SaveNotePayload = {
  id?: string;
  title: string;
  content: string;
  tags: string[];
  isArchived: boolean;
  isDraft: boolean;
};

async function persistNote(payload: SaveNotePayload): Promise<NoteItem> {
  const url = payload.id ? `/api/notes/${payload.id}` : '/api/notes';
  const method = payload.id ? 'PUT' : 'POST';

  const res = await fetch(url, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to save note');
  const data = await res.json();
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

async function deleteNote(id: string): Promise<void> {
  const res = await fetch(`/api/notes/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete note');
}

// ─── Hook ─────────────────────────────────────────────────────────────────────

export function useNotes({
  enabled = true,
  limit = 50,
}: {
  enabled?: boolean;
  limit?: number;
} = {}) {
  const queryClient = useQueryClient();

  const activeView = useAppStore((s) => s.activeView);
  const activeTag = useAppStore((s) => s.activeTag);
  const searchQuery = useAppStore((s) => s.searchQuery);
  const noteOwnerKey = useAppStore((s) => s.user?.id ?? 'guest');
  const setSelectedNoteId = useAppStore((s) => s.setSelectedNoteId);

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
      fetchNotes(activeView, activeTag, searchQuery, pageParam, limit),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage?.pagination?.nextCursor ?? undefined,
    enabled,
  });

  const notes = useMemo(
    () => data?.pages.flatMap((page) => page.notes) ?? [],
    [data],
  );

  const counts = data?.pages[0]?.counts ?? { all: 0, archived: 0, drafts: 0 };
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
    () => queryClient.removeQueries({ queryKey: ['notes'] }),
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

      queryClient.setQueriesData({ queryKey: ['notes'] }, (old: any) => {
        if (!old?.pages) return old;
        return {
          ...old,
          pages: old.pages.map((page: any) => ({
            ...page,
            notes: page.notes.map((n: NoteItem) =>
              n.id === payload.id
                ? {
                    ...n,
                    title: payload.title,
                    content: payload.content,
                    tags: payload.tags,
                    isArchived: payload.isArchived,
                    isDraft: payload.isDraft,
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
    onSuccess: (savedNote) => {
      if (!savedNote.isDraft) setSelectedNoteId(savedNote.id);
      invalidate();
    },
  });

  const { mutateAsync: archiveToggle } = useMutation({
    mutationFn: ({ id, isArchived }: { id: string; isArchived: boolean }) =>
      archiveNote(id, isArchived),
    onMutate: async ({ id, isArchived }) => {
      await queryClient.cancelQueries({ queryKey: ['notes'] });
      const previousData = queryClient.getQueryData(queryKey);

      queryClient.setQueriesData({ queryKey: ['notes'] }, (old: any) => {
        if (!old?.pages) return old;
        return {
          ...old,
          pages: old.pages.map((page: any) => ({
            ...page,
            notes: page.notes.map((n: NoteItem) =>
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
    onMutate: async (id: string) => {
      await queryClient.cancelQueries({ queryKey: ['notes'] });
      const previousData = queryClient.getQueryData(queryKey);

      queryClient.setQueriesData({ queryKey: ['notes'] }, (old: any) => {
        if (!old?.pages) return old;
        return {
          ...old,
          pages: old.pages.map((page: any) => ({
            ...page,
            notes: page.notes.filter((n: NoteItem) => n.id !== id),
            counts: {
              ...page.counts,
              all: Math.max(0, (page.counts?.all ?? 1) - 1),
            },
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
    onSettled: invalidate,
  });

  return {
    notes,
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
    clearCachedNotes,
  };
}
