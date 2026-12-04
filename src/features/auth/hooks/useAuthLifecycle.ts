'use client';

import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { refreshNoteLists } from '@/hooks/useNotes';
import { useAppStore } from '@/store/useAppStore';
import { migrateGuestNotesToAccount } from '@/lib/guest-notes';
import { toast } from '@/store/useToastStore';

const OAUTH_ERROR_MESSAGES: Record<string, string> = {
  access_denied: 'Sign-in was cancelled. You can try again whenever you’re ready.',
  email_missing: 'Your provider did not share an email address. Check its permissions and try again.',
  email_unverified: 'Use a provider account with a verified email address to sign in.',
  invalid_state: 'This sign-in request expired or could not be verified. Please try again.',
  connection_failed: 'Social sign-in could not be completed. Please try again.',
};

export function useAuthLifecycle(onOAuthWorkspaceEntry: () => void) {
  const setUser = useAppStore((state) => state.setUser);
  const setAuthReady = useAppStore((state) => state.setAuthReady);
  const queryClient = useQueryClient();
  const setColorTheme = useAppStore((state) => state.setColorTheme);
  const setFontTheme = useAppStore((state) => state.setFontTheme);
  const openSettings = useAppStore((state) => state.openSettings);
  const openAuthModal = useAppStore((state) => state.openAuthModal);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [socialOAuthResult, setSocialOAuthResult] = useState<string | null>(null);
  const [oauthError, setOauthError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem('inkwell_color_theme');
      const savedFont = localStorage.getItem('inkwell_font_theme');
      if (savedTheme) setColorTheme(savedTheme);
      if (savedFont) setFontTheme(savedFont);
    } catch (error) {
      console.error('Could not restore theme preferences:', error);
    }

    void (async () => {
      try {
        const response = await fetch('/api/auth/session');
        if (!response.ok) throw new Error(`Auth status request failed: ${response.status}`);
        const data = await response.json();
        if (data.user) {
          setSessionExpired(false);
          if (data.user.colorTheme) setColorTheme(data.user.colorTheme);
          if (data.user.fontTheme) setFontTheme(data.user.fontTheme);
          setUser(data.user);

          void migrateGuestNotesToAccount().then((migrated) => {
            if (migrated > 0) {
              void refreshNoteLists(queryClient);
              toast.success(`Imported ${migrated} offline note${migrated > 1 ? 's' : ''} to your account!`);
            }
          });
        } else {
          setUser(null);
          if (data.sessionExpired) setSessionExpired(true);
        }
      } catch (error) {
        console.error('Could not restore the current session:', error);
        setUser(null);
      } finally {
        setAuthReady();
      }
    })();
  }, [queryClient, setAuthReady, setColorTheme, setFontTheme, setUser]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get('social') ?? params.get('linkedin');
    if (!result) return;
    onOAuthWorkspaceEntry();
    setSocialOAuthResult(result);
    openSettings();
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`);
  }, [onOAuthWorkspaceEntry, openSettings]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get('auth_error');
    if (!result) return;
    const [, code] = result.split(':', 2);
    setOauthError(OAUTH_ERROR_MESSAGES[code] || 'Social sign-in is currently unavailable.');
    openAuthModal('login');
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`);
  }, [openAuthModal]);

  return {
    sessionExpired,
    setSessionExpired,
    socialOAuthResult,
    oauthError,
    setOauthError,
  };
}
