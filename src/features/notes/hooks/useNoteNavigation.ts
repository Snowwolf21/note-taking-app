'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useAppStore } from '@/store/useAppStore';
import { buildNoteUrl, parseNoteLocation, type NoteLocation, type NotesView } from '@/lib/note-url';

/**
 * The URL is the only source of truth for what the workspace shows. Navigation uses the History API,
 * which Next.js keeps in sync with usePathname/useSearchParams, so the workspace (and the editor's
 * focus) is not remounted when the URL changes.
 */
export function useNoteNavigation() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const location = useMemo(
    () => parseNoteLocation(pathname ?? '/notes', searchParams ?? new URLSearchParams()),
    [pathname, searchParams],
  );
  const locationRef = useRef(location);
  locationRef.current = location;

  const openAuthModal = useAppStore((state) => state.openAuthModal);
  const openSettings = useAppStore((state) => state.openSettings);

  const modal = searchParams?.get('modal');
  const modalMode = searchParams?.get('mode');
  useEffect(() => {
    if (modal === 'settings') openSettings();
    if (modal === 'auth') {
      openAuthModal(modalMode === 'register' || modalMode === 'changePassword' || modalMode === 'verifyEmail' ? modalMode : 'login');
    }
  }, [modal, modalMode, openAuthModal, openSettings]);

  const navigate = useCallback((change: Partial<NoteLocation>, options: { replace?: boolean } = {}) => {
    const url = buildNoteUrl({ ...locationRef.current, ...change });
    if (options.replace) window.history.replaceState(null, '', url);
    else window.history.pushState(null, '', url);
  }, []);

  // The editor instance must survive a new note receiving its id on the first autosave.
  const [newNote, setNewNote] = useState<{ sequence: number; savedId: string | null }>({ sequence: 0, savedId: null });
  const editorKey = location.isNew || (location.noteId && location.noteId === newNote.savedId)
    ? `new-${newNote.sequence}`
    : location.noteId;

  const handleNewNote = useCallback(() => {
    setNewNote(({ sequence }) => ({ sequence: sequence + 1, savedId: null }));
    navigate({ view: 'all', noteId: null, isNew: true, tag: null, search: '' });
  }, [navigate]);

  const handleNoteCreated = useCallback((id: string) => {
    setNewNote((current) => ({ ...current, savedId: id }));
    navigate({ noteId: id, isNew: false }, { replace: true });
  }, [navigate]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        handleNewNote();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleNewNote]);

  const handleSelectView = useCallback(
    (view: NotesView) => navigate({ view, noteId: null, isNew: false, tag: null, search: '' }),
    [navigate],
  );
  const handleSelectTag = useCallback(
    (tag: string | null) => navigate({ tag, noteId: null, isNew: false }),
    [navigate],
  );
  const handleSearchChange = useCallback(
    (search: string) => navigate({ search }, { replace: true }),
    [navigate],
  );
  const handleSelectNote = useCallback((id: string) => {
    if (id !== locationRef.current.noteId) navigate({ noteId: id, isNew: false });
  }, [navigate]);
  const handleCloseNote = useCallback(() => navigate({ noteId: null, isNew: false }), [navigate]);
  const resetWorkspace = useCallback(
    () => navigate({ view: 'all', noteId: null, isNew: false, tag: null, search: '' }, { replace: true }),
    [navigate],
  );

  return {
    ...location,
    editorKey,
    navigate,
    handleNewNote,
    handleNoteCreated,
    handleSelectView,
    handleSelectTag,
    handleSearchChange,
    handleSelectNote,
    handleCloseNote,
    resetWorkspace,
  };
}
