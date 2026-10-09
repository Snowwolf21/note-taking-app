'use client';

import { useCallback, useMemo, useRef, useState } from 'react';
import { LandingPage } from '@/components/LandingPage';
import type { NoteEditorHandle } from '@/components/NoteEditor';
import { useAuthLifecycle } from '@/features/auth/hooks/useAuthLifecycle';
import { useIdleSession } from '@/features/auth/hooks/useIdleSession';
import { AppDialogs } from '@/features/auth/components/AppDialogs';
import { WorkspaceShell } from '@/features/notes/components/WorkspaceShell';
import { useNoteActions } from '@/features/notes/hooks/useNoteActions';
import { useNoteNavigation } from '@/features/notes/hooks/useNoteNavigation';
import { useAppStore } from '@/store/useAppStore';
import { useNotes } from '@/hooks/useNotes';

export default function Home() {
  const user = useAppStore((state) => state.user);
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
  const [hasEnteredWorkspace, setHasEnteredWorkspace] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const isWorkspaceVisible = Boolean(user) || hasEnteredWorkspace;
  const {
    notes,
    counts,
    isLoading: notesLoading,
    loadError: notesError,
    retryFetch,
    saveNote,
    archiveToggle,
    deleteNote,
    clearCachedNotes,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
  } = useNotes({ enabled: isWorkspaceVisible });

  const onOAuthWorkspaceEntry = useCallback(() => {
    setHasEnteredWorkspace(true);
  }, []);
  const {
    socialOAuthResult,
    oauthError,
    setOauthError,
    sessionExpired: sessionExpiredFromAuth,
    setSessionExpired: setSessionExpiredFromAuth,
  } = useAuthLifecycle(onOAuthWorkspaceEntry);

  const onSessionExpired = useCallback(() => {
    setHasEnteredWorkspace(false);
    clearCachedNotes();
    setSessionExpired(true);
  }, [clearCachedNotes]);
  const { broadcastExpired } = useIdleSession(onSessionExpired, user?.id);

  const saveDraftBeforeLeaving = useCallback(
    () => noteEditorRef.current?.saveDraftIfDirty() ?? Promise.resolve(true),
    [],
  );
  const navigation = useNoteNavigation({
    isAuthenticated: Boolean(user),
    saveDraftBeforeLeaving,
  });
  const { resetWorkspaceNavigation } = navigation;
  const onExitWorkspace = useCallback(() => {
    setUser(null);
    setHasEnteredWorkspace(false);
  }, [setUser]);
  const actions = useNoteActions({
    user,
    saveNote,
    archiveToggle,
    deleteNote,
    clearCachedNotes,
    saveDraftBeforeLeaving,
    onExitWorkspace,
    broadcastExpired,
  });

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
  const selectedNote = useMemo(
    () => notes.find((note) => note.id === navigation.selectedNoteId) || null,
    [navigation.selectedNoteId, notes],
  );

  const handleExitGuest = useCallback(() => {
    setHasEnteredWorkspace(false);
    resetWorkspaceNavigation();
  }, [resetWorkspaceNavigation]);

  const handleDeleteRequest = useCallback((id: string) => {
    if (!user) {
      openAuthModal('login');
      return;
    }
    setNoteToDeleteId(id);
  }, [openAuthModal, setNoteToDeleteId, user]);

  const handleSelectColorTheme = useCallback(async (theme: string) => {
    setColorTheme(theme);
    if (!user) return;
    const response = await fetch('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update-settings', colorTheme: theme }),
    });
    if (!response.ok) throw new Error('Could not save the color theme preference.');
  }, [setColorTheme, user]);

  const handleSelectFontTheme = useCallback(async (font: string) => {
    setFontTheme(font);
    if (!user) return;
    const response = await fetch('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'update-settings', fontTheme: font }),
    });
    if (!response.ok) throw new Error('Could not save the font preference.');
  }, [setFontTheme, user]);

  return (
    <div
      className={`${isWorkspaceVisible ? 'flex h-dvh overflow-hidden' : 'min-h-dvh'} relative w-full bg-(--bg-main) text-(--text-main) transition-colors duration-150`}
      data-theme={colorTheme}
      data-font={fontTheme}
    >
      {!isWorkspaceVisible ? (
        <LandingPage
          onExplore={() => setHasEnteredWorkspace(true)}
          onSignIn={() => openAuthModal('login')}
          onRegister={() => openAuthModal('register')}
        />
      ) : (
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
          activeView={navigation.activeView}
          activeTag={navigation.activeTag}
          searchQuery={navigation.searchQuery}
          selectedNoteId={navigation.selectedNoteId}
          selectedNote={selectedNote}
          isNewNoteMode={navigation.isNewNoteMode}
          mobileSidebarOpen={mobileSidebarOpen}
          setMobileSidebarOpen={setMobileSidebarOpen}
          isSettingsOpen={isSettingsOpen}
          authModalOpen={authModal.isOpen}
          forgotPasswordOpen={isForgotPasswordOpen}
          noteToDeleteId={noteToDeleteId}
          onSelectView={navigation.handleSelectView}
          onSelectTag={navigation.handleSelectTag}
          onSearchChange={navigation.handleSearchChange}
          onSelectNote={navigation.handleSelectNote}
          onNewNote={navigation.handleNewNote}
          onBackMobile={() => { void navigation.handleBackMobile(); }}
          onOpenSettings={openSettings}
          onOpenAuth={openAuthModal}
          onLogout={() => { void actions.handleLogout(); }}
          onExitGuest={handleExitGuest}
          onSaveNote={actions.handleSaveNote}
          onSaveDraft={actions.handleSaveDraft}
          onDraftSaved={actions.handleDraftSaved}
          onArchiveToggle={actions.handleArchiveToggle}
          onPublishToSocial={actions.handlePublishToSocial}
          onDeleteRequest={handleDeleteRequest}
          logoutError={actions.logoutError}
        />
      )}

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
        onAuthSuccess={(authenticatedUser) => {
          setUser(authenticatedUser);
          setHasEnteredWorkspace(true);
          setSessionExpired(false);
          setSessionExpiredFromAuth(false);
          setOauthError(null);
        }}
        onOpenForgotPassword={openForgotPassword}
        onCloseForgotPassword={closeForgotPassword}
        onOpenLogin={() => openAuthModal('login')}
        onDeleteConfirm={actions.handleDeleteConfirm}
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
