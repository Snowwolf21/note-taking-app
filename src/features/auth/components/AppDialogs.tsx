'use client';

import { useRef } from 'react';
import dynamic from 'next/dynamic';
import type { AuthUser } from '@/store/useAppStore';

const SettingsModal = dynamic(
  () => import('@/components/SettingsModal').then((module) => module.SettingsModal),
  { ssr: false },
);
const AuthModal = dynamic(
  () => import('@/components/AuthModal').then((module) => module.AuthModal),
  { ssr: false },
);
const ForgotPasswordModal = dynamic(
  () => import('@/components/ForgotPasswordModal').then((module) => module.ForgotPasswordModal),
  { ssr: false },
);
const ConfirmModal = dynamic(
  () => import('@/components/ConfirmModal').then((module) => module.ConfirmModal),
  { ssr: false },
);
const SessionExpiredModal = dynamic(
  () => import('@/components/SessionExpiredModal').then((module) => module.SessionExpiredModal),
  { ssr: false },
);

/** A dialog's code loads the first time it opens. It then stays mounted, so typed input survives closing it. */
function useHasOpened(isOpen: boolean) {
  const hasOpened = useRef(isOpen);
  hasOpened.current ||= isOpen;
  return hasOpened.current;
}

interface AppDialogsProps {
  user: AuthUser | null;
  colorTheme: string;
  fontTheme: string;
  isSettingsOpen: boolean;
  authModal: { isOpen: boolean; view: 'login' | 'register' | 'changePassword' };
  isForgotPasswordOpen: boolean;
  noteToDeleteId: string | null;
  sessionExpired: boolean;
  socialOAuthResult: string | null;
  oauthError: string | null;
  onCloseSettings: () => void;
  onSelectColorTheme: (theme: string) => Promise<void>;
  onSelectFontTheme: (font: string) => Promise<void>;
  onCloseAuth: () => void;
  onAuthSuccess: (user: AuthUser) => void;
  onOpenForgotPassword: () => void;
  onCloseForgotPassword: () => void;
  onOpenLogin: () => void;
  onDeleteConfirm: () => Promise<void>;
  onCloseDelete: () => void;
  onSessionSignIn: () => void;
}

export function AppDialogs({
  user,
  colorTheme,
  fontTheme,
  isSettingsOpen,
  authModal,
  isForgotPasswordOpen,
  noteToDeleteId,
  sessionExpired,
  socialOAuthResult,
  oauthError,
  onCloseSettings,
  onSelectColorTheme,
  onSelectFontTheme,
  onCloseAuth,
  onAuthSuccess,
  onOpenForgotPassword,
  onCloseForgotPassword,
  onOpenLogin,
  onDeleteConfirm,
  onCloseDelete,
  onSessionSignIn,
}: AppDialogsProps) {
  const isSessionExpiredOpen = sessionExpired && !authModal.isOpen;
  const showSettings = useHasOpened(isSettingsOpen);
  const showAuth = useHasOpened(authModal.isOpen);
  const showForgotPassword = useHasOpened(isForgotPasswordOpen);
  const showConfirm = useHasOpened(Boolean(noteToDeleteId));
  const showSessionExpired = useHasOpened(isSessionExpiredOpen);

  return (
    <>
      {showSettings && (
        <SettingsModal
          isOpen={isSettingsOpen}
          onClose={onCloseSettings}
          colorTheme={colorTheme}
          fontTheme={fontTheme}
          onSelectColorTheme={onSelectColorTheme}
          onSelectFontTheme={onSelectFontTheme}
          isAuthenticated={Boolean(user)}
          oauthResult={socialOAuthResult}
        />
      )}
      {showAuth && (
        <AuthModal
          isOpen={authModal.isOpen}
          initialView={authModal.view}
          oauthError={oauthError}
          onClose={onCloseAuth}
          onAuthSuccess={onAuthSuccess}
          onOpenForgotPassword={onOpenForgotPassword}
        />
      )}
      {showForgotPassword && (
        <ForgotPasswordModal
          isOpen={isForgotPasswordOpen}
          onClose={onCloseForgotPassword}
          onOpenLogin={onOpenLogin}
        />
      )}
      {showConfirm && (
        <ConfirmModal
          isOpen={Boolean(noteToDeleteId)}
          title="Delete forever?"
          message="This note cannot be restored afterwards."
          confirmLabel="Delete forever"
          onConfirm={onDeleteConfirm}
          onClose={onCloseDelete}
        />
      )}
      {showSessionExpired && (
        <SessionExpiredModal
          isOpen={isSessionExpiredOpen}
          onSignIn={onSessionSignIn}
        />
      )}
    </>
  );
}
