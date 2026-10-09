'use client';

import { useCallback, useEffect } from 'react';
import { useAppStore, type NotesView } from '@/store/useAppStore';

interface UseNoteNavigationOptions {
  isAuthenticated: boolean;
  saveDraftBeforeLeaving: () => Promise<boolean>;
}

export function useNoteNavigation({
  isAuthenticated,
  saveDraftBeforeLeaving,
}: UseNoteNavigationOptions) {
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
  }, [
    isAuthenticated,
    openAuthModal,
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

  const handleSelectView = useCallback(async (view: NotesView) => {
    if (view === 'drafts' && !isAuthenticated) {
      openAuthModal('login');
      return;
    }
    if (!(await saveDraftBeforeLeaving())) return;
    setSelectedNoteId(null);
    setActiveView(view);
    setActiveTag(null);
    setIsNewNoteMode(false);
  }, [
    isAuthenticated,
    openAuthModal,
    saveDraftBeforeLeaving,
    setActiveTag,
    setActiveView,
    setIsNewNoteMode,
    setSelectedNoteId,
  ]);

  const handleSelectTag = useCallback(async (tag: string | null) => {
    if (!(await saveDraftBeforeLeaving())) return;
    setSelectedNoteId(null);
    setActiveTag(tag);
    setIsNewNoteMode(false);
  }, [saveDraftBeforeLeaving, setActiveTag, setIsNewNoteMode, setSelectedNoteId]);

  const handleSearchChange = useCallback(async (query: string) => {
    if (!(await saveDraftBeforeLeaving())) return;
    setSelectedNoteId(null);
    setSearchQuery(query);
  }, [saveDraftBeforeLeaving, setSearchQuery, setSelectedNoteId]);

  const handleSelectNote = useCallback(async (id: string) => {
    if (id === selectedNoteId && !isNewNoteMode) return;
    if (!(await saveDraftBeforeLeaving())) return;
    setSelectedNoteId(id);
    setIsNewNoteMode(false);
  }, [isNewNoteMode, saveDraftBeforeLeaving, selectedNoteId, setIsNewNoteMode, setSelectedNoteId]);

  const handleBackMobile = useCallback(async () => {
    if (!(await saveDraftBeforeLeaving())) return;
    setSelectedNoteId(null);
    setIsNewNoteMode(false);
  }, [saveDraftBeforeLeaving, setIsNewNoteMode, setSelectedNoteId]);

  const resetWorkspaceNavigation = useCallback(() => {
    setActiveView('all');
    setActiveTag(null);
    setSearchQuery('');
    setSelectedNoteId(null);
    setIsNewNoteMode(false);
  }, [setActiveTag, setActiveView, setIsNewNoteMode, setSearchQuery, setSelectedNoteId]);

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
