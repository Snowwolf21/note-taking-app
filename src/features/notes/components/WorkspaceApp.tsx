'use client';

import { Suspense, useCallback, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { NoteEditorHandle } from '@/components/NoteEditor';
import { useAuthLifecycle } from '@/features/auth/hooks/useAuthLifecycle';
import { useIdleSession } from '@/features/auth/hooks/useIdleSession';
import { WorkspaceDialogs } from '@/features/notes/components/WorkspaceDialogs';
import { preloadEditorOnIntent } from '@/features/notes/components/lazy-editor';
import { WorkspaceShell } from '@/features/notes/components/WorkspaceShell';
import { useNoteActions } from '@/features/notes/hooks/useNoteActions';
import { useNoteNavigation } from '@/features/notes/hooks/useNoteNavigation';
import { useAppStore } from '@/store/useAppStore';
import type { NoteItem } from '@/components/NoteList';
import { useNotes } from '@/hooks/useNotes';
import { toast } from '@/store/useToastStore';

/** The signed-in (or guest) workspace: wires notes, navigation, auth and dialogs to the layout. */
function WorkspaceAppContent() {
  const router = useRouter();
  const user = useAppStore((state) => state.user);
  const authReady = useAppStore((state) => state.authReady);
  const setUser = useAppStore((state) => state.setUser);
  const colorTheme = useAppStore((state) => state.colorTheme);
  const fontTheme = useAppStore((state) => state.fontTheme);
  const openSettings = useAppStore((state) => state.openSettings);
  const openAuthModal = useAppStore((state) => state.openAuthModal);
  const setNoteToDeleteId = useAppStore((state) => state.setNoteToDeleteId);
  const mobileSidebarOpen = useAppStore((state) => state.mobileSidebarOpen);
  const setMobileSidebarOpen = useAppStore((state) => state.setMobileSidebarOpen);

  const noteEditorRef = useRef<NoteEditorHandle>(null);
  const [sessionExpired, setSessionExpired] = useState(false);

  const navigation = useNoteNavigation();
  const { navigate, resetWorkspace } = navigation;

  const {
    notes, selectedNote: loadedNote, selectedNoteError, retrySelectedNote, counts, isLoading: notesLoading,
    loadError: notesError, retryFetch, saveNote, archiveToggle, deleteNote, restoreNote, clearCachedNotes,
    hasNextPage, isFetchingNextPage, fetchNextPage,
  } = useNotes({
    activeView: navigation.view,
    activeTag: navigation.tag,
    searchQuery: navigation.search,
    selectedNoteId: navigation.noteId,
    enabled: authReady,
  });

  // The open note must not disappear while it moves between the list and its own query.
  const lastNoteRef = useRef<NoteItem | null>(null);
  if (loadedNote) lastNoteRef.current = loadedNote;
  const selectedNote = loadedNote ??
    (!selectedNoteError && lastNoteRef.current?.id === navigation.noteId ? lastNoteRef.current : null);

  const onOAuthWorkspaceEntry = useCallback(() => {
    // OAuth callback entry
  }, []);

  const {
    socialOAuthResult, oauthError, setOauthError,
    sessionExpired: sessionExpiredFromAuth, setSessionExpired: setSessionExpiredFromAuth,
  } = useAuthLifecycle(onOAuthWorkspaceEntry);

  const onSessionExpired = useCallback(() => {
    clearCachedNotes();
    resetWorkspace();
    setSessionExpired(true);
  }, [clearCachedNotes, resetWorkspace]);
  
  const { broadcastExpired } = useIdleSession(onSessionExpired, user?.id);

  const onExitWorkspace = useCallback(() => {
    setUser(null);
    router.push('/');
  }, [router, setUser]);

  const actions = useNoteActions({
    user,
    selectedNote,
    editorRef: noteEditorRef,
    saveNote,
    archiveToggle,
    deleteNote,
    restoreNote,
    clearCachedNotes,
    onNoteDeleted: (id) => {
      if (id === navigation.noteId) navigate({ noteId: null, isNew: false }, { replace: true });
    },
    onNoteRestored: (note) => navigate({
      view: note.isDraft ? 'drafts' : note.isArchived ? 'archived' : 'all',
      noteId: note.id,
      isNew: false,
      tag: null,
      search: '',
    }),
    onExitWorkspace,
    broadcastExpired,
  });

  const handleMoveToNotes = useCallback(async (id: string) => {
    const snapshot = noteEditorRef.current?.getSnapshot();
    if (!snapshot || !(await noteEditorRef.current?.flush())) return;
    try {
      await saveNote({ id, ...snapshot, isDraft: false });
      navigate({ view: 'all', noteId: id });
    } catch {
      toast.error('Could not move the note. Please try again.');
    }
  }, [navigate, saveNote]);

  // How many loaded notes carry each tag, for the sidebar.
  const noteCounts = useMemo(() => {
    const tagsMap: Record<string, number> = {};
    for (const tag of notes.flatMap((note) => (Array.isArray(note.tags) ? note.tags : []))) tagsMap[tag] = (tagsMap[tag] || 0) + 1;
    return { ...counts, tagsMap };
  }, [counts, notes]);

  const uniqueTags = useMemo(() => Object.keys(noteCounts.tagsMap).sort(), [noteCounts.tagsMap]);

  const handleExitGuest = useCallback(() => router.push('/'), [router]);

  return (
    <div
      className="flex h-dvh overflow-hidden relative w-full bg-(--bg-main) text-(--text-main) transition-colors duration-150"
      data-theme={colorTheme}
      data-font={fontTheme}
      onPointerOver={preloadEditorOnIntent}
      onFocus={preloadEditorOnIntent}
    >
      <WorkspaceShell
        noteEditorRef={noteEditorRef}
        user={user}
        notes={notes}
        counts={noteCounts}
        uniqueTags={uniqueTags}
        notesLoading={notesLoading}
        notesError={notesError}
        retryFetch={() => { void retryFetch(); }}
        hasNextPage={hasNextPage}
        isFetchingNextPage={isFetchingNextPage}
        onLoadMore={() => { void fetchNextPage(); }}
        activeView={navigation.view}
        activeTag={navigation.tag}
        searchQuery={navigation.search}
        selectedNoteId={navigation.noteId}
        selectedNote={selectedNote}
        isNewNoteMode={navigation.isNew}
        editorKey={navigation.editorKey}
        authReady={authReady}
        selectedNoteError={selectedNoteError}
        onRetrySelectedNote={() => { void retrySelectedNote(); }}
        mobileSidebarOpen={mobileSidebarOpen}
        setMobileSidebarOpen={setMobileSidebarOpen}
        onSelectView={navigation.handleSelectView}
        onSelectTag={navigation.handleSelectTag}
        onSearchChange={navigation.handleSearchChange}
        onSelectNote={navigation.handleSelectNote}
        onNewNote={navigation.handleNewNote}
        onCloseNote={navigation.handleCloseNote}
        onOpenSettings={openSettings}
        onOpenAuth={openAuthModal}
        onLogout={() => { void actions.handleLogout(); }}
        onExitGuest={handleExitGuest}
        onSaveNote={actions.handleSaveNote}
        onNoteCreated={navigation.handleNoteCreated}
        onMoveToNotes={handleMoveToNotes}
        onArchiveToggle={actions.handleArchiveToggle}
        onPublishToSocial={actions.handlePublishToSocial}
        onMoveToTrash={actions.handleMoveToTrash}
        onRestoreNote={actions.handleRestore}
        onDeleteForever={setNoteToDeleteId}
        logoutError={actions.logoutError}
      />

      <WorkspaceDialogs
        user={user}
        noteEditorRef={noteEditorRef}
        resetWorkspace={resetWorkspace}
        sessionExpired={sessionExpired || sessionExpiredFromAuth}
        clearSessionExpired={() => {
          setSessionExpired(false);
          setSessionExpiredFromAuth(false);
        }}
        socialOAuthResult={socialOAuthResult}
        oauthError={oauthError}
        clearOauthError={() => setOauthError(null)}
        onDeleteConfirm={actions.handleDeleteForever}
      />
    </div>
  );
}

export function WorkspaceApp() {
  return (
    <Suspense fallback={<div className="h-dvh w-full bg-(--bg-main)" />}>
      <WorkspaceAppContent />
    </Suspense>
  );
}
