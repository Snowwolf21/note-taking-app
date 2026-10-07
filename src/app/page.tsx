'use client';

import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import dynamic from 'next/dynamic';
import { Plus } from 'lucide-react';
import { Sidebar } from '@/components/Sidebar';
import { NoteList, type NoteItem } from '@/components/NoteList';
import { NoteEditor } from '@/components/NoteEditor';
import type { NoteEditorHandle } from '@/components/NoteEditor';

import { useAppStore } from '@/store/useAppStore';
import { useNotes } from '@/hooks/useNotes';

// Dynamic lazy-loading for modals & widgets to split bundle size
const SettingsModal = dynamic(() => import('@/components/SettingsModal').then((m) => m.SettingsModal), { ssr: false });
const AuthModal = dynamic(() => import('@/components/AuthModal').then((m) => m.AuthModal), { ssr: false });
const ForgotPasswordModal = dynamic(() => import('@/components/ForgotPasswordModal').then((m) => m.ForgotPasswordModal), { ssr: false });
const ConfirmModal = dynamic(() => import('@/components/ConfirmModal').then((m) => m.ConfirmModal), { ssr: false });
const FloatingSettingsWidget = dynamic(() => import('@/components/FloatingSettingsWidget').then((m) => m.FloatingSettingsWidget), { ssr: false });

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

  // Server state & mutations via TanStack Query
  const { notes, counts, saveNote, archiveToggle, deleteNote, clearCachedNotes } = useNotes();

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
          if (data.user.colorTheme) setColorTheme(data.user.colorTheme);
          if (data.user.fontTheme) setFontTheme(data.user.fontTheme);
        } else {
          setUser(null);
        }
      } catch {
        setUser(null);
      }
    };
    checkAuth();
  }, [setColorTheme, setFontTheme, setUser]);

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
    await fetch('/api/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'logout' }),
    });
    setUser(null);
    clearCachedNotes();
    setActiveView('all');
    setActiveTag(null);
    setSearchQuery('');
    setSelectedNoteId(null);
    setIsNewNoteMode(false);
  };

  const selectedNote = useMemo(() => {
    return notes.find((n) => n.id === selectedNoteId) || null;
  }, [notes, selectedNoteId]);

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-(--bg-main) text-(--text-main) transition-colors duration-150 relative" data-theme={colorTheme} data-font={fontTheme}>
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
        noteCounts={noteCounts}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
      />

      {/* 2. Middle Note Directory Column */}
      <NoteList
        notes={notes}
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
        className={`flex-1 flex flex-col min-w-0 overflow-hidden ${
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

      {/* Modals & Dialogs (Dynamic Imported) */}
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
      />

      <AuthModal
        isOpen={authModal.isOpen}
        initialView={authModal.view}
        onClose={closeAuthModal}
        onAuthSuccess={(u) => {
          setUser(u);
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

      {/* Mobile FAB — create new note. Visible on mobile only, hidden when NoteEditor is active */}
      {!(selectedNoteId !== null || isNewNoteMode) && (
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
      <FloatingSettingsWidget onOpenSettings={openSettings} />
    </div>
  );
}
