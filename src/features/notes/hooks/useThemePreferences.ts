'use client';

import { useCallback } from 'react';
import { useAppStore } from '@/store/useAppStore';

/** Saves one appearance setting to the signed-in account; a guest's stays in this browser only. */
async function savePreference(setting: 'colorTheme' | 'fontTheme', value: string, what: string) {
  const response = await fetch('/api/account/settings', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ [setting]: value }),
  });
  if (!response.ok) throw new Error(`Could not save the ${what} preference.`);
}

/** The colour theme and font: applied at once, then saved to the account when someone is signed in. */
export function useThemePreferences() {
  const user = useAppStore((state) => state.user);
  const colorTheme = useAppStore((state) => state.colorTheme);
  const setColorTheme = useAppStore((state) => state.setColorTheme);
  const fontTheme = useAppStore((state) => state.fontTheme);
  const setFontTheme = useAppStore((state) => state.setFontTheme);

  const selectColorTheme = useCallback(async (theme: string) => {
    setColorTheme(theme);
    if (user) await savePreference('colorTheme', theme, 'color theme');
  }, [setColorTheme, user]);

  const selectFontTheme = useCallback(async (font: string) => {
    setFontTheme(font);
    if (user) await savePreference('fontTheme', font, 'font');
  }, [setFontTheme, user]);

  return { colorTheme, fontTheme, selectColorTheme, selectFontTheme };
}
