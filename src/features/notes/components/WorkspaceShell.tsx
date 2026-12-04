'use client';

import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { NoteList, type NoteItem, type NoteSummary } from '@/components/NoteList';
import type { NoteEditorHandle } from '@/components/NoteEditor';
// Not from the '@/components/editor' index, which would pull the whole editor into this page.
import { EditorEmptyState } from '@/components/editor/EditorEmptyState';
import { EditorErrorBoundary } from '@/components/editor/EditorErrorBoundary';
import { NoteUnavailable } from '@/components/editor/NoteUnavailable';
import { LazyNoteEditor, LazyTrashedNote } from '@/features/notes/components/lazy-editor';
import { Sidebar } from '@/components/Sidebar';
import { useAppStore, type AuthUser } from '@/store/useAppStore';
import type { NotesView } from '@/lib/note-url';
import { NoteNotFoundError, type NoteCounts, type SaveNotePayload } from '@/hooks/useNotes';

interface WorkspaceShellProps {
  noteEditorRef: React.RefObject<NoteEditorHandle | null>;
  user: AuthUser | null;
  notes: NoteSummary[];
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
  onSelectView: (view: NotesView) => void;
  onSelectTag: (tag: string | null) => void;
  onSearchChange: (query: string) => void;
  onSelectNote: (id: string) => void;
  onNewNote: () => void;
  onCloseNote: () => void;
  onOpenSettings: () => void;
  onOpenAuth: (view?: 'login' | 'register' | 'changePassword') => void;
  onLogout: () => void;
  onExitGuest: () => void;
  editorKey: string | null;
  authReady: boolean;
  selectedNoteError: Error | null;
  onRetrySelectedNote: () => void;
  onSaveNote: (payload: SaveNotePayload) => Promise<NoteItem>;
  onNoteCreated: (id: string) => void;
  onMoveToNotes: (id: string) => Promise<void>;
  onArchiveToggle: (id: string, currentArchived: boolean) => Promise<void>;
  onPublishToSocial: (noteId: string, accountIds: string[]) => Promise<Array<{
    accountId: string;
    provider: string;
    displayName: string;
    status: string;
    message: string;
  }>>;
  onMoveToTrash: (id: string) => void;
  onRestoreNote: (id: string) => void;
  onDeleteForever: (id: string) => void;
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
  onSelectView,
  onSelectTag,
  onSearchChange,
  onSelectNote,
  onNewNote,
  onCloseNote,
  onOpenSettings,
  onOpenAuth,
  onLogout,
  onExitGuest,
  editorKey,
  authReady,
  selectedNoteError,
  onRetrySelectedNote,
  onSaveNote,
  onNoteCreated,
  onMoveToNotes,
  onArchiveToggle,
  onPublishToSocial,
  onMoveToTrash,
  onRestoreNote,
  onDeleteForever,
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
          searchQuery={searchQuery}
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

      <main className="flex min-w-0 flex-1">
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
          onDeleteNote={onMoveToTrash}
          onRestoreNote={onRestoreNote}
          onDeleteForever={onDeleteForever}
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
        <EditorErrorBoundary key={editorKey} fallbackRawContent={selectedNote?.content || ''}>
          {authReady && selectedNote?.deletedAt ? (
            <LazyTrashedNote
              note={{ ...selectedNote, deletedAt: selectedNote.deletedAt }}
              onBack={onCloseNote}
              onRestore={onRestoreNote}
              onDeleteForever={onDeleteForever}
            />
          ) : editorKey && authReady && (selectedNote || isNewNoteMode) ? (
            <LazyNoteEditor
              key={editorKey}
              ref={noteEditorRef}
              note={selectedNote}
              ownerKey={user?.id ?? 'guest'}
              isGuest={!user}
              onSave={onSaveNote}
              onCreated={onNoteCreated}
              onMoveToNotes={onMoveToNotes}
              onPublishToSocial={onPublishToSocial}
              onBack={onCloseNote}
              onOpenAuth={() => onOpenAuth('register')}
            />
          ) : selectedNoteError ? (
            <NoteUnavailable
              isMissing={selectedNoteError instanceof NoteNotFoundError}
              onBack={onCloseNote}
              onRetry={onRetrySelectedNote}
            />
          ) : editorKey ? (
            <p role="status" className="m-auto text-sm text-(--text-muted)">Opening note…</p>
          ) : (
            <EditorEmptyState onNewNote={onNewNote} />
          )}
        </EditorErrorBoundary>
      </div>

      {!isZenMode && !(selectedNoteId !== null || isNewNoteMode || mobileSidebarOpen) && (
        <Button
          size="lg"
          aria-label="Create new note"
          data-opens-editor
          onClick={onNewNote}
          className="fixed bottom-6 left-1/2 z-40 -translate-x-1/2 rounded-full shadow-2xl md:hidden"
          leftIcon={<Plus className="h-5 w-5" aria-hidden="true" />}
        >
          New note
        </Button>
      )}
      </main>
    </>
  );
}
