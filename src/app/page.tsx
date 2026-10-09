'use client';

import { Suspense, useCallback, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { LandingPage } from '@/components/LandingPage';
import { WorkspaceApp } from '@/features/notes/components/WorkspaceApp';
import { AppDialogs } from '@/features/auth/components/AppDialogs';
import { useAuthLifecycle } from '@/features/auth/hooks/useAuthLifecycle';
import { useAppStore } from '@/store/useAppStore';

function HomePageContent() {
  const router = useRouter();
  const user = useAppStore((state) => state.user);
  const setUser = useAppStore((state) => state.setUser);
  const colorTheme = useAppStore((state) => state.colorTheme);
  const setColorTheme = useAppStore((state) => state.setColorTheme);
  const fontTheme = useAppStore((state) => state.fontTheme);
  const setFontTheme = useAppStore((state) => state.setFontTheme);
  const isSettingsOpen = useAppStore((state) => state.isSettingsOpen);
  const closeSettings = useAppStore((state) => state.closeSettings);
  const authModal = useAppStore((state) => state.authModal);
  const openAuthModal = useAppStore((state) => state.openAuthModal);
  const closeAuthModal = useAppStore((state) => state.closeAuthModal);
  const isForgotPasswordOpen = useAppStore((state) => state.isForgotPasswordOpen);
  const openForgotPassword = useAppStore((state) => state.openForgotPassword);
  const closeForgotPassword = useAppStore((state) => state.closeForgotPassword);

  // If already authenticated, redirect to workspace
  useEffect(() => {
    if (user) {
      router.replace('/notes');
    }
  }, [user, router]);

  const onOAuthWorkspaceEntry = useCallback(() => {
    router.push('/notes');
  }, [router]);

  const { socialOAuthResult, oauthError, sessionExpired } = useAuthLifecycle(onOAuthWorkspaceEntry);

  if (user) {
    return <WorkspaceApp initialView="all" />;
  }

  return (
    <div
      className="min-h-dvh relative w-full bg-(--bg-main) text-(--text-main) transition-colors duration-150"
      data-theme={colorTheme}
      data-font={fontTheme}
    >
      <LandingPage
        onExplore={() => router.push('/notes')}
        onSignIn={() => openAuthModal('login')}
        onRegister={() => openAuthModal('register')}
      />

      <AppDialogs
        user={user}
        colorTheme={colorTheme}
        fontTheme={fontTheme}
        isSettingsOpen={isSettingsOpen}
        authModal={authModal}
        isForgotPasswordOpen={isForgotPasswordOpen}
        noteToDeleteId={null}
        sessionExpired={sessionExpired}
        socialOAuthResult={socialOAuthResult}
        oauthError={oauthError}
        onCloseSettings={closeSettings}
        onSelectColorTheme={async (t) => { setColorTheme(t); }}
        onSelectFontTheme={async (f) => { setFontTheme(f); }}
        onCloseAuth={closeAuthModal}
        onAuthSuccess={(authenticatedUser) => {
          setUser(authenticatedUser);
          router.push('/notes');
        }}
        onOpenForgotPassword={openForgotPassword}
        onCloseForgotPassword={closeForgotPassword}
        onOpenLogin={() => openAuthModal('login')}
        onDeleteConfirm={async () => {}}
        onCloseDelete={() => {}}
        onSessionSignIn={() => openAuthModal('login')}
      />
    </div>
  );
}

export default function Home() {
  return (
    <Suspense fallback={<div className="min-h-dvh w-full bg-(--bg-main)" />}>
      <HomePageContent />
    </Suspense>
  );
}
