'use client';

import type { RefObject } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { NoteEditorHandle } from '@/components/NoteEditor';
import { AppDialogs } from '@/features/auth/components/AppDialogs';
import { useThemePreferences } from '@/features/notes/hooks/useThemePreferences';
import { refreshNoteLists } from '@/hooks/useNotes';
import { migrateGuestNotesToAccount } from '@/lib/guest-notes';
import { useAppStore, type AuthUser } from '@/store/useAppStore';
import { toast } from '@/store/useToastStore';

interface WorkspaceDialogsProps {
  user: AuthUser | null;
  noteEditorRef: RefObject<NoteEditorHandle | null>;
  resetWorkspace: () => void;
  sessionExpired: boolean;
  clearSessionExpired: () => void;
  socialOAuthResult: string | null;
  oauthError: string | null;
  clearOauthError: () => void;
  onDeleteConfirm: () => Promise<void>;
}

/** The workspace's dialogs (settings, sign-in, password reset, delete, session expired), opened from the store. */
export function WorkspaceDialogs({
  user, noteEditorRef, resetWorkspace, sessionExpired, clearSessionExpired, socialOAuthResult, oauthError, clearOauthError,
  onDeleteConfirm,
}: WorkspaceDialogsProps) {
  const queryClient = useQueryClient();
  const setUser = useAppStore((state) => state.setUser);
  const isSettingsOpen = useAppStore((state) => state.isSettingsOpen);
  const closeSettings = useAppStore((state) => state.closeSettings);
  const authModal = useAppStore((state) => state.authModal);
  const openAuthModal = useAppStore((state) => state.openAuthModal);
  const closeAuthModal = useAppStore((state) => state.closeAuthModal);
  const isForgotPasswordOpen = useAppStore((state) => state.isForgotPasswordOpen);
  const openForgotPassword = useAppStore((state) => state.openForgotPassword);
  const closeForgotPassword = useAppStore((state) => state.closeForgotPassword);
  const noteToDeleteId = useAppStore((state) => state.noteToDeleteId);
  const setNoteToDeleteId = useAppStore((state) => state.setNoteToDeleteId);
  const { colorTheme, fontTheme, selectColorTheme, selectFontTheme } = useThemePreferences();

  /** Signed in: save the open note, start a clean workspace, and bring any guest notes into the account. */
  const handleAuthSuccess = async (authenticatedUser: AuthUser) => {
    await noteEditorRef.current?.flush();
    resetWorkspace();
    setUser(authenticatedUser);
    clearSessionExpired();
    clearOauthError();
    const migrated = await migrateGuestNotesToAccount();
    if (migrated > 0) {
      toast.success(`Imported ${migrated} guest note${migrated > 1 ? 's' : ''} to your account!`);
      void refreshNoteLists(queryClient);
    }
  };

  return (
    <AppDialogs
      user={user}
      colorTheme={colorTheme}
      fontTheme={fontTheme}
      isSettingsOpen={isSettingsOpen}
      authModal={authModal}
      isForgotPasswordOpen={isForgotPasswordOpen}
      noteToDeleteId={noteToDeleteId}
      sessionExpired={sessionExpired}
      socialOAuthResult={socialOAuthResult}
      oauthError={oauthError}
      onCloseSettings={closeSettings}
      onSelectColorTheme={selectColorTheme}
      onSelectFontTheme={selectFontTheme}
      onCloseAuth={closeAuthModal}
      onAuthSuccess={handleAuthSuccess}
      onOpenForgotPassword={openForgotPassword}
      onCloseForgotPassword={closeForgotPassword}
      onOpenLogin={() => openAuthModal('login')}
      onDeleteConfirm={onDeleteConfirm}
      onCloseDelete={() => setNoteToDeleteId(null)}
      onSessionSignIn={() => {
        clearSessionExpired();
        openAuthModal('login');
      }}
    />
  );
}
