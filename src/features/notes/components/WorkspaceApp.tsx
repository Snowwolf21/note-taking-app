'use client';

import { Suspense, useCallback, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import type { NoteEditorHandle } from '@/components/NoteEditor';
import { useAuthLifecycle } from '@/features/auth/hooks/useAuthLifecycle';
import { useIdleSession } from '@/features/auth/hooks/useIdleSession';
import { AppDialogs } from '@/features/auth/components/AppDialogs';
import { preloadEditorOnIntent } from '@/features/notes/components/lazy-editor';
import { WorkspaceShell } from '@/features/notes/components/WorkspaceShell';
import { useNoteActions } from '@/features/notes/hooks/useNoteActions';
import { useNoteNavigation } from '@/features/notes/hooks/useNoteNavigation';
import { useAppStore } from '@/store/useAppStore';
import type { NoteItem } from '@/components/NoteList';
import { refreshNoteLists, useNotes } from '@/hooks/useNotes';
import { migrateGuestNotesToAccount } from '@/lib/guest-notes';
import { toast } from '@/store/useToastStore';

function WorkspaceAppContent() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const user = useAppStore((state) => state.user);
  const authReady = useAppStore((state) => state.authReady);
  const setUser = useAppStore((state) => state.setUser);
  const colorTheme = useAppStore((state) => state.colorTheme);
  const setColorTheme = useAppStore((state) => state.setColorTheme);
  const fontTheme = useAppStore((state) => state.fontTheme);
  const setFontTheme = useAppStore((state) => state.setFontTheme);
  const isSettingsOpen = useAppStore((state) => state.isSettingsOpen);
  const openSettings = useAppStore((state) => state.openSettings);
  const closeSettings = useAppStore((state) => state.closeSettings);
  const authModal = useAppStore((state) => state.authModal);
  const openAuthModal = useAppStore((state) => state.openAuthModal);
  const closeAuthModal = useAppStore((state) => state.closeAuthModal);
  const isForgotPasswordOpen = useAppStore((state) => state.isForgotPasswordOpen);
  const openForgotPassword = useAppStore((state) => state.openForgotPassword);
  const closeForgotPassword = useAppStore((state) => state.closeForgotPassword);
  const noteToDeleteId = useAppStore((state) => state.noteToDeleteId);
  const setNoteToDeleteId = useAppStore((state) => state.setNoteToDeleteId);
  const mobileSidebarOpen = useAppStore((state) => state.mobileSidebarOpen);
  const setMobileSidebarOpen = useAppStore((state) => state.setMobileSidebarOpen);

  const noteEditorRef = useRef<NoteEditorHandle>(null);
  const [sessionExpired, setSessionExpired] = useState(false);

  const navigation = useNoteNavigation();
  const { navigate, resetWorkspace } = navigation;

  const {
    notes,
    selectedNote: loadedNote,
    selectedNoteError,
    retrySelectedNote,
    counts,
    isLoading: notesLoading,
    loadError: notesError,
    retryFetch,
    saveNote,
    archiveToggle,
    deleteNote,
    restoreNote,
    clearCachedNotes,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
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
    socialOAuthResult,
    oauthError,
    setOauthError,
    sessionExpired: sessionExpiredFromAuth,
    setSessionExpired: setSessionExpiredFromAuth,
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

  const noteCounts = useMemo(() => {
    const tagsMap: Record<string, number> = {};
    notes.forEach((note) => {
      if (!Array.isArray(note.tags)) return;
      note.tags.forEach((tag) => {
        tagsMap[tag] = (tagsMap[tag] || 0) + 1;
      });
    });
    return { ...counts, tagsMap };
  }, [counts, notes]);

  const uniqueTags = useMemo(() => Object.keys(noteCounts.tagsMap).sort(), [noteCounts.tagsMap]);

  const handleExitGuest = useCallback(() => {
    router.push('/');
  }, [router]);

  const handleSelectColorTheme = useCallback(
    async (theme: string) => {
      setColorTheme(theme);
      if (!user) return;
      const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update-settings', colorTheme: theme }),
      });
      if (!response.ok) throw new Error('Could not save the color theme preference.');
    },
    [setColorTheme, user]
  );

  const handleSelectFontTheme = useCallback(
    async (font: string) => {
      setFontTheme(font);
      if (!user) return;
      const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update-settings', fontTheme: font }),
      });
      if (!response.ok) throw new Error('Could not save the font preference.');
    },
    [setFontTheme, user]
  );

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
        retryFetch={() => {
          void retryFetch();
        }}
        hasNextPage={hasNextPage}
        isFetchingNextPage={isFetchingNextPage}
        onLoadMore={() => {
          void fetchNextPage();
        }}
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
        onLogout={() => {
          void actions.handleLogout();
        }}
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

      <AppDialogs
        user={user}
        colorTheme={colorTheme}
        fontTheme={fontTheme}
        isSettingsOpen={isSettingsOpen}
        authModal={authModal}
        isForgotPasswordOpen={isForgotPasswordOpen}
        noteToDeleteId={noteToDeleteId}
        sessionExpired={sessionExpired || sessionExpiredFromAuth}
        socialOAuthResult={socialOAuthResult}
        oauthError={oauthError}
        onCloseSettings={closeSettings}
        onSelectColorTheme={handleSelectColorTheme}
        onSelectFontTheme={handleSelectFontTheme}
        onCloseAuth={closeAuthModal}
        onAuthSuccess={async (authenticatedUser) => {
          await noteEditorRef.current?.flush();
          resetWorkspace();
          setUser(authenticatedUser);
          setSessionExpired(false);
          setSessionExpiredFromAuth(false);
          setOauthError(null);
          const migrated = await migrateGuestNotesToAccount();
          if (migrated > 0) {
            toast.success(`Imported ${migrated} guest note${migrated > 1 ? 's' : ''} to your account!`);
            void refreshNoteLists(queryClient);
          }
        }}
        onOpenForgotPassword={openForgotPassword}
        onCloseForgotPassword={closeForgotPassword}
        onOpenLogin={() => openAuthModal('login')}
        onDeleteConfirm={actions.handleDeleteForever}
        onCloseDelete={() => setNoteToDeleteId(null)}
        onSessionSignIn={() => {
          setSessionExpired(false);
          setSessionExpiredFromAuth(false);
          openAuthModal('login');
        }}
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
