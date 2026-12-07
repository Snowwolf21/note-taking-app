'use client';

import { create } from 'zustand';
import { DEFAULT_COLOR_THEME } from '@/lib/themes';

// ─── Types ──────────────────────────────────────────────────────────────────

export interface AuthUser {
  id: string;
  email: string;
  name?: string | null;
  colorTheme: string;
  fontTheme: string;
  /** Whether the owner has confirmed they receive mail at `email`. */
  emailVerified?: boolean;
}

export type AuthModalView = 'login' | 'register' | 'changePassword' | 'verifyEmail';

interface AppState {
  // ── Navigation ────────────────────────────────────────────────────────────
  mobileSidebarOpen: boolean;

  // ── Themes ────────────────────────────────────────────────────────────────
  colorTheme: string;
  fontTheme: string;

  // ── Auth ──────────────────────────────────────────────────────────────────
  user: AuthUser | null;
  /** False until the first session check finishes, so nothing loads or saves as the wrong owner. */
  authReady: boolean;

  // ── Modals ────────────────────────────────────────────────────────────────
  isSettingsOpen: boolean;
  authModal: { isOpen: boolean; view: AuthModalView };
  isForgotPasswordOpen: boolean;
  noteToDeleteId: string | null;
  isZenMode: boolean;

  // ── Actions ───────────────────────────────────────────────────────────────
  setMobileSidebarOpen: (v: boolean) => void;
  toggleZenMode: () => void;
  setZenMode: (v: boolean) => void;

  setColorTheme: (theme: string) => void;
  setFontTheme: (font: string) => void;

  setUser: (user: AuthUser | null) => void;
  setAuthReady: () => void;

  openSettings: () => void;
  closeSettings: () => void;
  openAuthModal: (view?: AuthModalView) => void;
  closeAuthModal: () => void;
  openForgotPassword: () => void;
  closeForgotPassword: () => void;
  setNoteToDeleteId: (id: string | null) => void;
}

// ─── Store ───────────────────────────────────────────────────────────────────

export const useAppStore = create<AppState>((set) => ({
  // ── Navigation defaults ───────────────────────────────────────────────────
  mobileSidebarOpen: false,

  // ── Theme defaults (overridden from localStorage on mount in page.tsx) ────
  colorTheme: DEFAULT_COLOR_THEME,
  fontTheme: 'sans',

  // ── Auth ──────────────────────────────────────────────────────────────────
  user: null,
  authReady: false,

  // ── Modal defaults ────────────────────────────────────────────────────────
  isSettingsOpen: false,
  authModal: { isOpen: false, view: 'login' },
  isForgotPasswordOpen: false,
  noteToDeleteId: null,
  isZenMode: false,

  // ── Actions ───────────────────────────────────────────────────────────────
  setMobileSidebarOpen: (v) => set({ mobileSidebarOpen: v }),
  toggleZenMode: () => set((state) => ({ isZenMode: !state.isZenMode })),
  setZenMode: (v) => set({ isZenMode: v }),

  setColorTheme: (theme) => {
    document.documentElement.setAttribute('data-theme', theme);
    set({ colorTheme: theme });
    try {
      localStorage.setItem('inkwell_color_theme', theme);
    } catch (error) {
      console.error('Could not persist the color theme preference:', error);
    }
  },

  setFontTheme: (font) => {
    document.documentElement.setAttribute('data-font', font);
    set({ fontTheme: font });
    try {
      localStorage.setItem('inkwell_font_theme', font);
    } catch (error) {
      console.error('Could not persist the font preference:', error);
    }
  },

  setUser: (user) => set({ user }),
  setAuthReady: () => set({ authReady: true }),

  openSettings: () => set({ isSettingsOpen: true }),
  closeSettings: () => set({ isSettingsOpen: false }),
  openAuthModal: (view = 'login') => set({ authModal: { isOpen: true, view } }),
  closeAuthModal: () =>
    set((state) => ({ authModal: { ...state.authModal, isOpen: false } })),
  openForgotPassword: () => set({ isForgotPasswordOpen: true }),
  closeForgotPassword: () => set({ isForgotPasswordOpen: false }),
  setNoteToDeleteId: (id) => set({ noteToDeleteId: id }),
}));
