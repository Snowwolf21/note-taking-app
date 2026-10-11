'use client';

import { Suspense, useCallback, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { NoteEditorHandle } from '@/components/NoteEditor';
import { useAuthLifecycle } from '@/features/auth/hooks/useAuthLifecycle';
import { useIdleSession } from '@/features/auth/hooks/useIdleSession';
import { AppDialogs } from '@/features/auth/components/AppDialogs';
import { WorkspaceShell } from '@/features/notes/components/WorkspaceShell';
import { useNoteActions } from '@/features/notes/hooks/useNoteActions';
import { useNoteNavigation } from '@/features/notes/hooks/useNoteNavigation';
import { useAppStore, type NotesView } from '@/store/useAppStore';
import { useNotes } from '@/hooks/useNotes';
import { migrateGuestNotesToAccount } from '@/lib/guest-notes';
import { toast } from '@/store/useToastStore';

interface WorkspaceAppProps {
  initialView?: NotesView;
  initialNoteId?: string | null;
  isNewNote?: boolean;
}

function WorkspaceAppContent({
  initialView,
  initialNoteId,
  isNewNote,
}: WorkspaceAppProps) {
  const router = useRouter();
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
  const [sessionExpired, setSessionExpired] = useState(false);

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
  } = useNotes({ enabled: true });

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
    setSessionExpired(true);
  }, [clearCachedNotes]);
  const { broadcastExpired } = useIdleSession(onSessionExpired, user?.id);

  const saveDraftBeforeLeaving = useCallback(
    () => noteEditorRef.current?.saveDraftIfDirty() ?? Promise.resolve(true),
    []
  );

  const navigation = useNoteNavigation({
    isAuthenticated: Boolean(user),
    saveDraftBeforeLeaving,
    initialView,
    initialNoteId,
    isNewNote,
  });

  const onExitWorkspace = useCallback(() => {
    setUser(null);
    router.push('/');
  }, [router, setUser]);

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
    [navigation.selectedNoteId, notes]
  );

  const handleExitGuest = useCallback(() => {
    router.push('/');
  }, [router]);

  const handleDeleteRequest = useCallback(
    (id: string) => {
      if (!user) {
        openAuthModal('login');
        return;
      }
      setNoteToDeleteId(id);
    },
    [openAuthModal, setNoteToDeleteId, user]
  );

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
        onBackMobile={() => {
          void navigation.handleBackMobile();
        }}
        onOpenSettings={openSettings}
        onOpenAuth={openAuthModal}
        onLogout={() => {
          void actions.handleLogout();
        }}
        onExitGuest={handleExitGuest}
        onSaveNote={actions.handleSaveNote}
        onSaveDraft={actions.handleSaveDraft}
        onDraftSaved={actions.handleDraftSaved}
        onArchiveToggle={actions.handleArchiveToggle}
        onPublishToSocial={actions.handlePublishToSocial}
        onDeleteRequest={handleDeleteRequest}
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
          setUser(authenticatedUser);
          setSessionExpired(false);
          setSessionExpiredFromAuth(false);
          setOauthError(null);
          const migrated = await migrateGuestNotesToAccount();
          if (migrated > 0) {
            toast.success(`Imported ${migrated} guest note${migrated > 1 ? 's' : ''} to your account!`);
            clearCachedNotes();
          }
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

export function WorkspaceApp(props: WorkspaceAppProps) {
  return (
    <Suspense fallback={<div className="h-dvh w-full bg-(--bg-main)" />}>
      <WorkspaceAppContent {...props} />
    </Suspense>
  );
}
