'use client';

import dynamic from 'next/dynamic';
import { Plus } from 'lucide-react';
import { NoteList, type NoteItem } from '@/components/NoteList';
import { NoteEditor, type NoteEditorHandle } from '@/components/NoteEditor';
import { EditorErrorBoundary } from '@/components/editor/EditorErrorBoundary';
import { Sidebar } from '@/components/Sidebar';
import { useAppStore, type AuthUser, type NotesView } from '@/store/useAppStore';
import type { NoteCounts } from '@/hooks/useNotes';

const FloatingSettingsWidget = dynamic(
  () => import('@/components/FloatingSettingsWidget').then((module) => module.FloatingSettingsWidget),
  { ssr: false },
);

interface WorkspaceShellProps {
  noteEditorRef: React.RefObject<NoteEditorHandle | null>;
  user: AuthUser | null;
  notes: NoteItem[];
  counts: NoteCounts & { tagsMap: Record<string, number> };
  uniqueTags: string[];
  notesLoading: boolean;
  notesError: string | null;
  retryFetch: () => void;
  hasNextPage?: boolean;
  isFetchingNextPage?: boolean;
  onLoadMore?: () => void;
  activeView: NotesView;
  activeTag: string | null;
  searchQuery: string;
  selectedNoteId: string | null;
  selectedNote: NoteItem | null;
  isNewNoteMode: boolean;
  mobileSidebarOpen: boolean;
  setMobileSidebarOpen: (open: boolean) => void;
  isSettingsOpen: boolean;
  authModalOpen: boolean;
  forgotPasswordOpen: boolean;
  noteToDeleteId: string | null;
  onSelectView: (view: NotesView) => void;
  onSelectTag: (tag: string | null) => void;
  onSearchChange: (query: string) => void;
  onSelectNote: (id: string) => void;
  onNewNote: () => void;
  onBackMobile: () => void;
  onOpenSettings: () => void;
  onOpenAuth: (view?: 'login' | 'register' | 'changePassword') => void;
  onLogout: () => void;
  onExitGuest: () => void;
  onSaveNote: (note: { id?: string; title: string; content: string; tags: string[]; isArchived: boolean; isDraft: false }) => Promise<void>;
  onSaveDraft: (note: { id?: string; title: string; content: string; tags: string[]; isArchived: false; isDraft: true }) => Promise<NoteItem>;
  onDraftSaved: (note: NoteItem) => void;
  onArchiveToggle: (id: string, currentArchived: boolean) => Promise<void>;
  onPublishToSocial: (noteId: string, accountIds: string[]) => Promise<Array<{
    accountId: string;
    provider: string;
    displayName: string;
    status: string;
    message: string;
  }>>;
  onDeleteRequest: (id: string) => void;
  logoutError: string | null;
}

export function WorkspaceShell({
  noteEditorRef,
  user,
  notes,
  counts,
  uniqueTags,
  notesLoading,
  notesError,
  retryFetch,
  hasNextPage,
  isFetchingNextPage,
  onLoadMore,
  activeView,
  activeTag,
  searchQuery,
  selectedNoteId,
  selectedNote,
  isNewNoteMode,
  mobileSidebarOpen,
  setMobileSidebarOpen,
  isSettingsOpen,
  authModalOpen,
  forgotPasswordOpen,
  noteToDeleteId,
  onSelectView,
  onSelectTag,
  onSearchChange,
  onSelectNote,
  onNewNote,
  onBackMobile,
  onOpenSettings,
  onOpenAuth,
  onLogout,
  onExitGuest,
  onSaveNote,
  onSaveDraft,
  onDraftSaved,
  onArchiveToggle,
  onPublishToSocial,
  onDeleteRequest,
  logoutError,
}: WorkspaceShellProps) {
  const isZenMode = useAppStore((state) => state.isZenMode);

  return (
    <>
      {!isZenMode && (
        <Sidebar
          activeView={activeView}
          onSelectView={onSelectView}
          tags={uniqueTags}
          activeTag={activeTag}
          onSelectTag={onSelectTag}
          onNewNote={onNewNote}
          onOpenSettings={onOpenSettings}
          user={user}
          onOpenAuth={onOpenAuth}
          onLogout={onLogout}
          logoutError={logoutError}
          onExitGuest={onExitGuest}
          noteCounts={counts}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />
      )}

      {!isZenMode && (
        <NoteList
          notes={notes}
          tags={uniqueTags}
          isLoading={notesLoading}
          loadError={notesError}
          onRetryLoad={() => { void retryFetch(); }}
          selectedNoteId={selectedNoteId}
          onSelectNote={onSelectNote}
          searchQuery={searchQuery}
          onSearchChange={onSearchChange}
          activeTag={activeTag}
          onSelectTag={onSelectTag}
          onClearTag={() => { void onSelectTag(null); }}
          activeView={activeView}
          onNewNote={onNewNote}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          isNewNoteMode={isNewNoteMode}
          onArchiveNote={onArchiveToggle}
          onDeleteNote={onDeleteRequest}
          hasNextPage={hasNextPage}
          isFetchingNextPage={isFetchingNextPage}
          onLoadMore={onLoadMore}
        />
      )}

      <div
        className={`motion-fade-up flex min-w-0 flex-1 flex-col overflow-hidden ${
          isZenMode || selectedNoteId !== null || isNewNoteMode ? 'flex' : 'hidden md:flex'
        }`}
      >
        <EditorErrorBoundary fallbackRawContent={selectedNote?.content || ''}>
          <NoteEditor
            ref={noteEditorRef}
            note={selectedNote}
            onSaveNote={onSaveNote}
            onSaveDraft={onSaveDraft}
            onDraftSaved={onDraftSaved}
            onArchiveToggle={onArchiveToggle}
            onDeleteNote={onDeleteRequest}
            onPublishToSocial={onPublishToSocial}
            onBackMobile={onBackMobile}
            onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
            isNewNoteMode={isNewNoteMode}
            isGuest={!user}
            onOpenAuth={() => onOpenAuth('login')}
          />
        </EditorErrorBoundary>
      </div>

      {!isZenMode && !(selectedNoteId !== null || isNewNoteMode || mobileSidebarOpen) && (
        <button
          type="button"
          onClick={onNewNote}
          className="fixed bottom-6 left-1/2 z-40 flex -translate-x-1/2 items-center space-x-2 rounded-full bg-(--primary) px-6 py-3.5 text-(--primary-contrast) shadow-2xl ring-2 ring-(--primary)/40 btn-interactive focus-ring md:hidden"
          aria-label="Create New Note"
          title="Create New Note"
        >
          <Plus className="h-5 w-5" aria-hidden="true" />
          <span className="text-sm font-bold">New Note</span>
        </button>
      )}

      {!isZenMode && (
        <FloatingSettingsWidget
          onOpenSettings={onOpenSettings}
          isCovered={isSettingsOpen || authModalOpen || forgotPasswordOpen || Boolean(noteToDeleteId)}
        />
      )}
    </>
  );
}
