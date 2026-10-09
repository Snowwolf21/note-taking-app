'use client';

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
  return (
    <>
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
      <AuthModal
        isOpen={authModal.isOpen}
        initialView={authModal.view}
        oauthError={oauthError}
        onClose={onCloseAuth}
        onAuthSuccess={onAuthSuccess}
        onOpenForgotPassword={onOpenForgotPassword}
      />
      <ForgotPasswordModal
        isOpen={isForgotPasswordOpen}
        onClose={onCloseForgotPassword}
        onOpenLogin={onOpenLogin}
      />
      <ConfirmModal
        isOpen={Boolean(noteToDeleteId)}
        title="Delete Note"
        message="Are you sure you want to delete this note? This action cannot be undone."
        confirmLabel="Delete Note"
        onConfirm={onDeleteConfirm}
        onClose={onCloseDelete}
      />
      <SessionExpiredModal
        isOpen={sessionExpired && !authModal.isOpen}
        onSignIn={onSessionSignIn}
      />
    </>
  );
}
