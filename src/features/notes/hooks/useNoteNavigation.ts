'use client';

import { useCallback, useEffect } from 'react';
import { useRouter, useSearchParams, useParams, usePathname } from 'next/navigation';
import { useAppStore, type NotesView } from '@/store/useAppStore';

interface UseNoteNavigationOptions {
  isAuthenticated: boolean;
  saveDraftBeforeLeaving: () => Promise<boolean>;
  initialView?: NotesView;
  initialNoteId?: string | null;
  isNewNote?: boolean;
}

export function useNoteNavigation({
  isAuthenticated,
  saveDraftBeforeLeaving,
  initialView,
  initialNoteId,
  isNewNote,
}: UseNoteNavigationOptions) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const routeParams = useParams<{ id?: string }>();
  const pathname = usePathname();

  const activeView = useAppStore((state) => state.activeView);
  const activeTag = useAppStore((state) => state.activeTag);
  const searchQuery = useAppStore((state) => state.searchQuery);
  const selectedNoteId = useAppStore((state) => state.selectedNoteId);
  const isNewNoteMode = useAppStore((state) => state.isNewNoteMode);
  const setActiveView = useAppStore((state) => state.setActiveView);
  const setActiveTag = useAppStore((state) => state.setActiveTag);
  const setSearchQuery = useAppStore((state) => state.setSearchQuery);
  const setSelectedNoteId = useAppStore((state) => state.setSelectedNoteId);
  const setIsNewNoteMode = useAppStore((state) => state.setIsNewNoteMode);
  const openAuthModal = useAppStore((state) => state.openAuthModal);
  const openSettings = useAppStore((state) => state.openSettings);

  // Sync route / path params on load and URL changes
  useEffect(() => {
    if (initialView && initialView !== activeView) {
      setActiveView(initialView);
    } else if (pathname) {
      if (pathname.startsWith('/drafts') && activeView !== 'drafts') {
        setActiveView('drafts');
      } else if (pathname.startsWith('/archived') && activeView !== 'archived') {
        setActiveView('archived');
      } else if (pathname.startsWith('/notes') && activeView !== 'all') {
        setActiveView('all');
      }
    }

    const noteIdParam = routeParams?.id ?? initialNoteId;
    if (noteIdParam) {
      if (noteIdParam === 'new' || isNewNote) {
        setIsNewNoteMode(true);
        setSelectedNoteId(null);
      } else if (noteIdParam !== selectedNoteId) {
        setSelectedNoteId(noteIdParam);
        setIsNewNoteMode(false);
      }
    }

    // Query parameters: tag, search, modal
    if (searchParams) {
      const tagFromQuery = searchParams.get('tag');
      if (tagFromQuery && tagFromQuery !== activeTag) {
        setActiveTag(tagFromQuery);
      }

      const searchFromQuery = searchParams.get('search');
      if (searchFromQuery && searchFromQuery !== searchQuery) {
        setSearchQuery(searchFromQuery);
      }

      const modalFromQuery = searchParams.get('modal');
      if (modalFromQuery === 'settings') {
        openSettings();
      } else if (modalFromQuery === 'auth') {
        const mode = searchParams.get('mode') as 'login' | 'register' | 'changePassword' | null;
        openAuthModal(mode || 'login');
      }
    }
  }, [
    activeTag,
    activeView,
    initialNoteId,
    initialView,
    isNewNote,
    openAuthModal,
    openSettings,
    pathname,
    routeParams?.id,
    searchParams,
    searchQuery,
    selectedNoteId,
    setActiveTag,
    setActiveView,
    setIsNewNoteMode,
    setSearchQuery,
    setSelectedNoteId,
  ]);

  const handleNewNote = useCallback(async () => {
    if (!(await saveDraftBeforeLeaving())) return;
    if (!isAuthenticated) {
      openAuthModal('login');
      return;
    }
    setActiveView('all');
    setActiveTag(null);
    setSelectedNoteId(null);
    setIsNewNoteMode(true);
    router.push('/notes/new');
  }, [
    isAuthenticated,
    openAuthModal,
    router,
    saveDraftBeforeLeaving,
    setActiveTag,
    setActiveView,
    setIsNewNoteMode,
    setSelectedNoteId,
  ]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        void handleNewNote();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleNewNote]);

  const handleSelectView = useCallback(
    async (view: NotesView) => {
      if (view === 'drafts' && !isAuthenticated) {
        openAuthModal('login');
        return;
      }
      if (!(await saveDraftBeforeLeaving())) return;
      setSelectedNoteId(null);
      setActiveView(view);
      setActiveTag(null);
      setIsNewNoteMode(false);
      const targetPath = view === 'all' ? '/notes' : `/${view}`;
      router.push(targetPath);
    },
    [
      isAuthenticated,
      openAuthModal,
      router,
      saveDraftBeforeLeaving,
      setActiveTag,
      setActiveView,
      setIsNewNoteMode,
      setSelectedNoteId,
    ]
  );

  const handleSelectTag = useCallback(
    async (tag: string | null) => {
      if (!(await saveDraftBeforeLeaving())) return;
      setSelectedNoteId(null);
      setActiveTag(tag);
      setIsNewNoteMode(false);
      const viewPrefix = activeView === 'all' ? '/notes' : `/${activeView}`;
      const query = tag ? `?tag=${encodeURIComponent(tag)}` : '';
      router.push(`${viewPrefix}${query}`);
    },
    [activeView, router, saveDraftBeforeLeaving, setActiveTag, setIsNewNoteMode, setSelectedNoteId]
  );

  const handleSearchChange = useCallback(
    async (query: string) => {
      if (!(await saveDraftBeforeLeaving())) return;
      setSelectedNoteId(null);
      setSearchQuery(query);
      const viewPrefix = activeView === 'all' ? '/notes' : `/${activeView}`;
      const params = new URLSearchParams();
      if (activeTag) params.set('tag', activeTag);
      if (query.trim()) params.set('search', query.trim());
      const queryString = params.toString() ? `?${params.toString()}` : '';
      router.replace(`${viewPrefix}${queryString}`);
    },
    [activeTag, activeView, router, saveDraftBeforeLeaving, setSearchQuery, setSelectedNoteId]
  );

  const handleSelectNote = useCallback(
    async (id: string) => {
      if (id === selectedNoteId && !isNewNoteMode) return;
      if (!(await saveDraftBeforeLeaving())) return;
      setSelectedNoteId(id);
      setIsNewNoteMode(false);
      const viewPrefix = activeView === 'all' ? '/notes' : `/${activeView}`;
      const query = activeTag ? `?tag=${encodeURIComponent(activeTag)}` : '';
      router.push(`${viewPrefix}/${id}${query}`);
    },
    [
      activeTag,
      activeView,
      isNewNoteMode,
      router,
      saveDraftBeforeLeaving,
      selectedNoteId,
      setIsNewNoteMode,
      setSelectedNoteId,
    ]
  );

  const handleBackMobile = useCallback(async () => {
    if (!(await saveDraftBeforeLeaving())) return;
    setSelectedNoteId(null);
    setIsNewNoteMode(false);
    const viewPrefix = activeView === 'all' ? '/notes' : `/${activeView}`;
    router.push(viewPrefix);
  }, [activeView, router, saveDraftBeforeLeaving, setIsNewNoteMode, setSelectedNoteId]);

  const resetWorkspaceNavigation = useCallback(() => {
    setActiveView('all');
    setActiveTag(null);
    setSearchQuery('');
    setSelectedNoteId(null);
    setIsNewNoteMode(false);
    router.push('/notes');
  }, [router, setActiveTag, setActiveView, setIsNewNoteMode, setSearchQuery, setSelectedNoteId]);

  return {
    activeView,
    activeTag,
    searchQuery,
    selectedNoteId,
    isNewNoteMode,
    handleNewNote,
    handleSelectView,
    handleSelectTag,
    handleSearchChange,
    handleSelectNote,
    handleBackMobile,
    resetWorkspaceNavigation,
  };
}
