'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Plus } from 'lucide-react';
import { Sidebar } from '@/components/Sidebar';
import { NoteList, type NoteItem } from '@/components/NoteList';
import { NoteEditor } from '@/components/NoteEditor';
import type { NoteEditorHandle } from '@/components/NoteEditor';
import { LandingPage } from '@/components/LandingPage';
import { SessionExpiredModal } from '@/components/SessionExpiredModal';

import { useAppStore } from '@/store/useAppStore';
import { useNotes } from '@/hooks/useNotes';
import { SESSION_IDLE_TIMEOUT_MS } from '@/lib/session-constants';

// Dynamic lazy-loading for modals & widgets to split bundle size
const SettingsModal = dynamic(() => import('@/components/SettingsModal').then((m) => m.SettingsModal), { ssr: false });
const AuthModal = dynamic(() => import('@/components/AuthModal').then((m) => m.AuthModal), { ssr: false });
const ForgotPasswordModal = dynamic(() => import('@/components/ForgotPasswordModal').then((m) => m.ForgotPasswordModal), { ssr: false });
const ConfirmModal = dynamic(() => import('@/components/ConfirmModal').then((m) => m.ConfirmModal), { ssr: false });
const FloatingSettingsWidget = dynamic(() => import('@/components/FloatingSettingsWidget').then((m) => m.FloatingSettingsWidget), { ssr: false });
const SESSION_CHANNEL_NAME = 'inkwell-auth-session';

export default function Home() {
  // Store state & actions
  const activeView = useAppStore((s) => s.activeView);
  const setActiveView = useAppStore((s) => s.setActiveView);
  const activeTag = useAppStore((s) => s.activeTag);
  const setActiveTag = useAppStore((s) => s.setActiveTag);
  const searchQuery = useAppStore((s) => s.searchQuery);
  const setSearchQuery = useAppStore((s) => s.setSearchQuery);
  const selectedNoteId = useAppStore((s) => s.selectedNoteId);
  const setSelectedNoteId = useAppStore((s) => s.setSelectedNoteId);
  const isNewNoteMode = useAppStore((s) => s.isNewNoteMode);
  const setIsNewNoteMode = useAppStore((s) => s.setIsNewNoteMode);
  const mobileSidebarOpen = useAppStore((s) => s.mobileSidebarOpen);
  const setMobileSidebarOpen = useAppStore((s) => s.setMobileSidebarOpen);
  const colorTheme = useAppStore((s) => s.colorTheme);
  const setColorTheme = useAppStore((s) => s.setColorTheme);
  const fontTheme = useAppStore((s) => s.fontTheme);
  const setFontTheme = useAppStore((s) => s.setFontTheme);
  const user = useAppStore((s) => s.user);
  const setUser = useAppStore((s) => s.setUser);
  const isSettingsOpen = useAppStore((s) => s.isSettingsOpen);
  const openSettings = useAppStore((s) => s.openSettings);
  const closeSettings = useAppStore((s) => s.closeSettings);
  const authModal = useAppStore((s) => s.authModal);
  const openAuthModal = useAppStore((s) => s.openAuthModal);
  const closeAuthModal = useAppStore((s) => s.closeAuthModal);
  const isForgotPasswordOpen = useAppStore((s) => s.isForgotPasswordOpen);
  const openForgotPassword = useAppStore((s) => s.openForgotPassword);
  const closeForgotPassword = useAppStore((s) => s.closeForgotPassword);
  const noteToDeleteId = useAppStore((s) => s.noteToDeleteId);
  const setNoteToDeleteId = useAppStore((s) => s.setNoteToDeleteId);
  const noteEditorRef = useRef<NoteEditorHandle>(null);
  const [socialOAuthResult, setSocialOAuthResult] = useState<string | null>(null);
  const [authCheckComplete, setAuthCheckComplete] = useState(false);
  const [hasEnteredWorkspace, setHasEnteredWorkspace] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const [oauthError, setOauthError] = useState<string | null>(null);
  const sessionChannelRef = useRef<BroadcastChannel | null>(null);

  // Server state & mutations via TanStack Query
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
  } = useNotes();
  const clearCachedNotesRef = useRef(clearCachedNotes);
  clearCachedNotesRef.current = clearCachedNotes;

  // Initial load: restore themes from localStorage & check auth status
  useEffect(() => {
    const savedTheme = localStorage.getItem('inkwell_color_theme');
    const savedFont = localStorage.getItem('inkwell_font_theme');
    if (savedTheme) setColorTheme(savedTheme);
    if (savedFont) setFontTheme(savedFont);

    const checkAuth = async () => {
      try {
        const res = await fetch('/api/auth');
        const data = await res.json();
        if (data.user) {
          setUser(data.user);
          setSessionExpired(false);
          if (data.user.colorTheme) setColorTheme(data.user.colorTheme);
          if (data.user.fontTheme) setFontTheme(data.user.fontTheme);
        } else {
          setUser(null);
          if (data.sessionExpired) setSessionExpired(true);
        }
      } catch {
        setUser(null);
      } finally {
        setAuthCheckComplete(true);
      }
    };
    checkAuth();
  }, [setColorTheme, setFontTheme, setUser]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get('social') ?? params.get('linkedin');
    if (!result) return;
    setHasEnteredWorkspace(true);
    setSocialOAuthResult(result);
    openSettings();
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`);
  }, [openSettings]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const result = params.get('auth_error');
    if (!result) return;
    const [, code] = result.split(':', 2);
    const messages: Record<string, string> = {
      access_denied: 'Sign-in was cancelled. You can try again whenever you’re ready.',
      email_missing: 'Your provider did not share an email address. Check its permissions and try again.',
      email_unverified: 'Use a provider account with a verified email address to sign in.',
      invalid_state: 'This sign-in request expired or could not be verified. Please try again.',
      connection_failed: 'Social sign-in could not be completed. Please try again.',
    };
    setOauthError(messages[code] || 'Social sign-in is currently unavailable.');
    openAuthModal('login');
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`);
  }, [openAuthModal]);

  // Calculate unique tags across the current note view.
  const noteCounts = useMemo(() => {
    const tagsMap: Record<string, number> = {};

    notes.forEach((n) => {
      if (Array.isArray(n.tags)) {
        n.tags.forEach((t) => {
          tagsMap[t] = (tagsMap[t] || 0) + 1;
        });
      }
    });

    return { ...counts, tagsMap };
  }, [counts, notes]);

  const uniqueTags = useMemo(() => {
    return Object.keys(noteCounts.tagsMap).sort();
  }, [noteCounts]);

  const saveDraftBeforeLeaving = useCallback(async () => {
    return noteEditorRef.current?.saveDraftIfDirty() ?? true;
  }, []);

  const handleSessionExpired = useCallback(async () => {
    sessionChannelRef.current?.postMessage({ type: 'expired' });
    const response = await fetch('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'logout' }),
    }).catch((error: unknown) => {
      console.error('Could not revoke the expired session:', error);
      return null;
    });
    if (response && !response.ok) {
      console.error('Could not revoke the expired session:', response.status);
    }
    setUser(null);
    setHasEnteredWorkspace(false);
    setActiveView('all');
    setActiveTag(null);
    setSearchQuery('');
    setSelectedNoteId(null);
    setIsNewNoteMode(false);
    clearCachedNotesRef.current();
    setSessionExpired(true);
  }, [
    setActiveTag,
    setActiveView,
    setIsNewNoteMode,
    setSearchQuery,
    setSelectedNoteId,
    setUser,
  ]);

  useEffect(() => {
    if (!user) return;

    let lastActivityAt = Date.now();
    let lastHeartbeatAt = lastActivityAt;
    let lastBroadcastAt = lastActivityAt;
    let expired = false;
    let idleTimer: ReturnType<typeof setTimeout>;
    const channel = typeof BroadcastChannel === 'undefined'
      ? null
      : new BroadcastChannel(SESSION_CHANNEL_NAME);
    sessionChannelRef.current = channel;

    const expireSession = () => {
      if (expired) return;
      expired = true;
      void handleSessionExpired();
    };

    const scheduleExpiration = () => {
      clearTimeout(idleTimer);
      const remainingMs = SESSION_IDLE_TIMEOUT_MS - (Date.now() - lastActivityAt);
      idleTimer = setTimeout(expireSession, Math.max(0, remainingMs));
    };

    const resetIdleTimer = () => {
      lastActivityAt = Date.now();
      scheduleExpiration();

      if (channel && lastActivityAt - lastBroadcastAt >= 1_000) {
        lastBroadcastAt = lastActivityAt;
        channel.postMessage({ type: 'activity', at: lastActivityAt });
      }

      if (lastActivityAt - lastHeartbeatAt < 60_000) return;
      lastHeartbeatAt = lastActivityAt;
      void fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'session-activity' }),
      }).then((response) => {
        if (response.status === 401) {
          expireSession();
        } else if (!response.ok) {
          console.error('Could not refresh session activity:', response.status);
        }
      }).catch((error: unknown) => {
        console.error('Could not refresh session activity:', error);
      });
    };

    if (channel) {
      channel.onmessage = (event: MessageEvent<unknown>) => {
        if (!event.data || typeof event.data !== 'object') return;
        const message = event.data as { type?: unknown; at?: unknown };
        if (message.type === 'expired') {
          expireSession();
        } else if (
          message.type === 'activity' &&
          typeof message.at === 'number' &&
          Number.isFinite(message.at) &&
          message.at > lastActivityAt
        ) {
          lastActivityAt = message.at;
          scheduleExpiration();
        }
      };
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastActivityAt >= SESSION_IDLE_TIMEOUT_MS) {
        expireSession();
      } else {
        resetIdleTimer();
      }
    };

    scheduleExpiration();
    window.addEventListener('pointerdown', resetIdleTimer);
    window.addEventListener('pointermove', resetIdleTimer);
    window.addEventListener('keydown', resetIdleTimer);
    window.addEventListener('scroll', resetIdleTimer, true);
    window.addEventListener('touchstart', resetIdleTimer);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      clearTimeout(idleTimer);
      window.removeEventListener('pointerdown', resetIdleTimer);
      window.removeEventListener('pointermove', resetIdleTimer);
      window.removeEventListener('keydown', resetIdleTimer);
      window.removeEventListener('scroll', resetIdleTimer, true);
      window.removeEventListener('touchstart', resetIdleTimer);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (sessionChannelRef.current === channel) sessionChannelRef.current = null;
      channel?.close();
    };
  }, [handleSessionExpired, user]);

  const handleNewNote = useCallback(async () => {
    if (!(await saveDraftBeforeLeaving())) return;
    if (!user) {
      openAuthModal('login');
      return;
    }
    setActiveView('all');
    setActiveTag(null);
    setSelectedNoteId(null);
    setIsNewNoteMode(true);
  }, [
    openAuthModal,
    saveDraftBeforeLeaving,
    setActiveView,
    setActiveTag,
    setSelectedNoteId,
    setIsNewNoteMode,
    user,
  ]);

  // Global Keyboard Shortcuts (Cmd+N for New Note)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        void handleNewNote();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleNewNote]);

  const handleSaveNote = async (noteData: {
    id?: string;
    title: string;
    content: string;
    tags: string[];
    isArchived: boolean;
    isDraft: false;
  }) => {
    if (!user) {
      openAuthModal('login');
      return;
    }
    await saveNote(noteData);
    setActiveView(noteData.isArchived ? 'archived' : 'all');
    setActiveTag(null);
    setSearchQuery('');
    setIsNewNoteMode(false);
  };

  const handleSaveDraft = async (noteData: {
    id?: string;
    title: string;
    content: string;
    tags: string[];
    isArchived: false;
    isDraft: true;
  }) => {
    if (!user) {
      openAuthModal('login');
      throw new Error('Sign in to save drafts.');
    }
    return saveNote(noteData);
  };

  const handleDraftSaved = (draft: NoteItem) => {
    setActiveView('drafts');
    setActiveTag(null);
    setSearchQuery('');
    setSelectedNoteId(draft.id);
    setIsNewNoteMode(false);
  };

  const handleSelectView = async (view: 'all' | 'archived' | 'drafts') => {
    if (view === 'drafts' && !user) {
      openAuthModal('login');
      return;
    }
    if (!(await saveDraftBeforeLeaving())) return;
    setSelectedNoteId(null);
    setActiveView(view);
    setActiveTag(null);
    setIsNewNoteMode(false);
  };

  const handleSelectTag = async (tag: string | null) => {
    if (!(await saveDraftBeforeLeaving())) return;
    setSelectedNoteId(null);
    setActiveTag(tag);
    setIsNewNoteMode(false);
  };

  const handleSearchChange = async (query: string) => {
    if (!(await saveDraftBeforeLeaving())) return;
    setSelectedNoteId(null);
    setSearchQuery(query);
  };

  const handleSelectNote = async (id: string) => {
    if (id === selectedNoteId && !isNewNoteMode) return;
    if (!(await saveDraftBeforeLeaving())) return;
    setSelectedNoteId(id);
    setIsNewNoteMode(false);
  };

  const handleArchiveToggle = async (id: string, currentArchived: boolean) => {
    if (!user) {
      openAuthModal('login');
      return;
    }
    await archiveToggle({ id, isArchived: !currentArchived });
  };

  const handlePublishToSocial = async (noteId: string, accountIds: string[]) => {
    if (!user) {
      openAuthModal('login');
      throw new Error('Sign in to publish to social networks.');
    }
    const response = await fetch('/api/social/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ noteId, accountIds, requestId: crypto.randomUUID() }),
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Could not publish to selected social networks.');
    }
    return data.results as Array<{
      accountId: string;
      provider: string;
      displayName: string;
      status: string;
      message: string;
    }>;
  };

  const handleDeleteConfirm = async () => {
    if (!noteToDeleteId) return;
    if (!user) {
      openAuthModal('login');
      return;
    }
    await deleteNote(noteToDeleteId);
    if (selectedNoteId === noteToDeleteId) {
      setSelectedNoteId(null);
    }
    setNoteToDeleteId(null);
  };

  const handleLogout = async () => {
    if (!(await saveDraftBeforeLeaving())) return;
    setLogoutError(null);
    try {
      const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
      });
      if (!response.ok) throw new Error('The server could not revoke this session.');
      sessionChannelRef.current?.postMessage({ type: 'expired' });
    } catch (error) {
      console.error('Sign out failed:', error);
      setLogoutError('Sign out failed. Your session is still active; please try again.');
      return;
    }
    setUser(null);
    setHasEnteredWorkspace(false);
    clearCachedNotes();
    setActiveView('all');
    setActiveTag(null);
    setSearchQuery('');
    setSelectedNoteId(null);
    setIsNewNoteMode(false);
  };

  const handleExitGuest = () => {
    setHasEnteredWorkspace(false);
    setActiveView('all');
    setActiveTag(null);
    setSearchQuery('');
    setSelectedNoteId(null);
    setIsNewNoteMode(false);
  };

  const selectedNote = useMemo(() => {
    return notes.find((n) => n.id === selectedNoteId) || null;
  }, [notes, selectedNoteId]);
  const isWorkspaceVisible = Boolean(user) || hasEnteredWorkspace;

  return (
    <div
      className={`${isWorkspaceVisible ? 'flex h-dvh overflow-hidden' : 'min-h-dvh'} relative w-full bg-(--bg-main) text-(--text-main) transition-colors duration-150`}
      data-theme={colorTheme}
      data-font={fontTheme}
    >
      {!authCheckComplete ? (
        <div className="flex min-h-dvh w-full items-center justify-center" role="status" aria-label="Loading Inkwell">
          <div className="flex items-center gap-3 text-(--text-muted)">
            <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-(--primary)" />
            <span className="text-sm font-semibold tracking-wide">Opening Inkwell…</span>
          </div>
        </div>
      ) : !isWorkspaceVisible ? (
        <LandingPage
          onExplore={() => setHasEnteredWorkspace(true)}
          onSignIn={() => openAuthModal('login')}
          onRegister={() => openAuthModal('register')}
        />
      ) : (
        <>
      {/* 1. Left Sidebar Navigation */}
      <Sidebar
        activeView={activeView}
        onSelectView={handleSelectView}
        tags={uniqueTags}
        activeTag={activeTag}
        onSelectTag={handleSelectTag}
        onNewNote={handleNewNote}
        onOpenSettings={openSettings}
        user={user}
        onOpenAuth={(view = 'login') => openAuthModal(view)}
        onLogout={handleLogout}
        logoutError={logoutError}
        onExitGuest={handleExitGuest}
        noteCounts={noteCounts}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      {/* 2. Middle Note Directory Column */}
      <NoteList
        notes={notes}
        isLoading={notesLoading}
        loadError={notesError}
        onRetryLoad={() => { void retryFetch(); }}
        selectedNoteId={selectedNoteId}
        onSelectNote={handleSelectNote}
        searchQuery={searchQuery}
        onSearchChange={handleSearchChange}
        activeTag={activeTag}
        onSelectTag={handleSelectTag}
        onClearTag={() => void handleSelectTag(null)}
        activeView={activeView}
        onNewNote={handleNewNote}
        onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
        isNewNoteMode={isNewNoteMode}
        onArchiveNote={(id, currentArchived) => handleArchiveToggle(id, currentArchived)}
        onDeleteNote={(id) => {
          if (!user) { openAuthModal('login'); return; }
          setNoteToDeleteId(id);
        }}
      />

      {/* 3. Right Main Note Editor / Reader Panel */}
      {/* On mobile: hidden by default (NoteList is default). Shown only when a note is selected or new note mode is active. On md+ always visible. */}
      <div
        className={`motion-fade-up flex-1 flex flex-col min-w-0 overflow-hidden ${
          selectedNoteId !== null || isNewNoteMode ? 'flex' : 'hidden md:flex'
        }`}
      >
        <NoteEditor
          ref={noteEditorRef}
          note={selectedNote}
          onSaveNote={handleSaveNote}
          onSaveDraft={handleSaveDraft}
          onDraftSaved={handleDraftSaved}
          onArchiveToggle={handleArchiveToggle}
          onDeleteNote={(id) => {
            if (!user) {
              openAuthModal('login');
              return;
            }
            setNoteToDeleteId(id);
          }}
          onPublishToSocial={handlePublishToSocial}
          onBackMobile={() => {
            void (async () => {
              if (!(await saveDraftBeforeLeaving())) return;
              setSelectedNoteId(null);
              setIsNewNoteMode(false);
            })();
          }}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          isNewNoteMode={isNewNoteMode}
          isGuest={!user}
          onOpenAuth={() => openAuthModal('login')}
        />
      </div>

      {/* Mobile FAB — create new note. Visible on mobile only, hidden when NoteEditor is active */}
      {!(selectedNoteId !== null || isNewNoteMode || mobileSidebarOpen) && (
        <button
          onClick={handleNewNote}
          className="md:hidden fixed bottom-6 left-1/2 -translate-x-1/2 z-40 px-6 py-3.5 bg-(--primary) text-(--primary-contrast) rounded-full shadow-2xl btn-interactive focus-ring flex items-center space-x-2 ring-2 ring-(--primary)/40"
          aria-label="Create New Note"
          title="Create New Note"
        >
          <Plus className="w-5 h-5" />
          <span className="text-sm font-bold">New Note</span>
        </button>
      )}

      {/* Floating & Draggable Settings & Theme Widget (All Viewports) */}
      <FloatingSettingsWidget
        onOpenSettings={openSettings}
        isCovered={isSettingsOpen || authModal.isOpen || isForgotPasswordOpen || Boolean(noteToDeleteId)}
      />
        </>
      )}

      {/* Shared dialogs are available from both the landing page and workspace. */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={closeSettings}
        colorTheme={colorTheme}
        fontTheme={fontTheme}
        onSelectColorTheme={async (t) => {
          setColorTheme(t);
          if (user) {
            await fetch('/api/auth', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'update-settings', colorTheme: t }),
            });
          }
        }}
        onSelectFontTheme={async (f) => {
          setFontTheme(f);
          if (user) {
            await fetch('/api/auth', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'update-settings', fontTheme: f }),
            });
          }
        }}
        isAuthenticated={Boolean(user)}
        oauthResult={socialOAuthResult}
      />

      <AuthModal
        isOpen={authModal.isOpen}
        initialView={authModal.view}
        oauthError={oauthError}
        onClose={closeAuthModal}
        onAuthSuccess={(authenticatedUser) => {
          setUser(authenticatedUser);
          setHasEnteredWorkspace(true);
          setSessionExpired(false);
          setOauthError(null);
        }}
        onOpenForgotPassword={openForgotPassword}
      />

      <ForgotPasswordModal
        isOpen={isForgotPasswordOpen}
        onClose={closeForgotPassword}
        onOpenLogin={() => openAuthModal('login')}
      />

      <ConfirmModal
        isOpen={Boolean(noteToDeleteId)}
        title="Delete Note"
        message="Are you sure you want to delete this note? This action cannot be undone."
        confirmLabel="Delete Note"
        onConfirm={handleDeleteConfirm}
        onClose={() => setNoteToDeleteId(null)}
      />
      <SessionExpiredModal
        isOpen={sessionExpired && !authModal.isOpen}
        onSignIn={() => {
          setSessionExpired(false);
          openAuthModal('login');
        }}
      />
    </div>
  );
}
