'use client';

import React, { useRef, useMemo } from 'react';
import { NoteCard } from './notes/NoteCard';
import { NoteListHeader } from './notes/NoteListHeader';
import { EmptyNotes } from './notes/EmptyNotes';
import { LoaderCircle } from 'lucide-react';
import type { NotesView } from '@/lib/note-url';
import { Button } from '@/components/ui/Button';

export interface NoteItem {
  id: string;
  title: string;
  content: string;
  tags: string[];
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
  isDraft: boolean;
  /** Set while the note is in the trash. */
  deletedAt?: string | null;
}

/** A note as the list holds it: the full text is only loaded for the note that is open. */
export type NoteSummary = Omit<NoteItem, 'content'> & { preview: string };

interface NoteListProps {
  notes: NoteSummary[];
  tags?: string[];
  isLoading: boolean;
  loadError: string | null;
  onRetryLoad: () => void;
  selectedNoteId: string | null;
  onSelectNote: (id: string) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  activeTag: string | null;
  onSelectTag?: (tag: string | null) => void;
  onClearTag: () => void;
  activeView: NotesView;
  onNewNote: () => void;
  onOpenMobileSidebar: () => void;
  isNewNoteMode?: boolean;
  onArchiveNote: (id: string, currentArchived: boolean) => void;
  onDeleteNote: (id: string) => void;
  onRestoreNote: (id: string) => void;
  onDeleteForever: (id: string) => void;
  hasNextPage?: boolean;
  isFetchingNextPage?: boolean;
  onLoadMore?: () => void;
}

/** The middle column: search, filters and the notes of the current view, with arrow-key (and j/k) navigation. */
export function NoteList({
  notes, tags, isLoading, loadError, onRetryLoad, selectedNoteId, onSelectNote, searchQuery, onSearchChange,
  activeTag, onSelectTag, onClearTag, activeView, onNewNote, onOpenMobileSidebar, isNewNoteMode = false,
  onArchiveNote, onDeleteNote, onRestoreNote, onDeleteForever, hasNextPage = false, isFetchingNextPage = false, onLoadMore,
}: NoteListProps) {
  const listRef = useRef<HTMLDivElement>(null);

  // Extract unique available tags for horizontal pill navigation
  const availableTags = useMemo(
    () => tags ?? Array.from(new Set(notes.flatMap((n) => (Array.isArray(n.tags) ? n.tags : [])))),
    [notes, tags]
  );

  const scrollNoteIntoView = (noteId: string) => {
    requestAnimationFrame(() => {
      const el = document.getElementById(`note-item-${noteId}`);
      if (el) {
        el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        el.focus();
      }
    });
  };

  const open = (id: string) => {
    onSelectNote(id);
    scrollNoteIntoView(id);
  };

  // Arrow keys and j/k move through the list (wrapping around); Enter shows the open note.
  const handleListKeyDown = (e: React.KeyboardEvent) => {
    if (notes.length === 0) return;
    const currentIndex = notes.findIndex((n) => n.id === selectedNoteId);
    if (e.key === 'ArrowDown' || e.key === 'j') {
      e.preventDefault();
      open(notes[currentIndex === -1 ? 0 : (currentIndex + 1) % notes.length].id);
    } else if (e.key === 'ArrowUp' || e.key === 'k') {
      e.preventDefault();
      open(notes[currentIndex <= 0 ? notes.length - 1 : currentIndex - 1].id);
    } else if (e.key === 'Enter') {
      if (selectedNoteId) scrollNoteIntoView(selectedNoteId);
      else open(notes[0].id);
    }
  };

  return (
    <div
      className={`motion-fade-up w-full md:w-80 xl:w-96 bg-(--bg-surface) border-r border-(--border-color) flex-col h-full shrink-0 relative ${
        selectedNoteId !== null || isNewNoteMode ? 'hidden md:flex' : 'flex'
      }`}
      aria-label="Notes Directory"
    >
      <NoteListHeader
        activeView={activeView}
        searchQuery={searchQuery}
        onSearchChange={onSearchChange}
        availableTags={availableTags}
        activeTag={activeTag}
        onSelectTag={onSelectTag}
        onClearTag={onClearTag}
        onNewNote={onNewNote}
        onOpenMobileSidebar={onOpenMobileSidebar}
        onNavigateDown={() => { if (notes.length > 0) open(selectedNoteId || notes[0].id); }}
        onEscape={() => { if (selectedNoteId) scrollNoteIntoView(selectedNoteId); }}
      />

      {/* Note List Scrollable Container */}
      <div
        ref={listRef}
        onKeyDown={handleListKeyDown}
        tabIndex={0}
        role="region"
        aria-label="Note list"
        className="flex-1 overflow-y-auto p-3 space-y-2 focus-ring outline-none"
      >
        {loadError && notes.length > 0 && (
          <p className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-(--danger-text)" role="alert">
            Notes could not be refreshed: {loadError}
            <Button variant="link" size="sm" onClick={onRetryLoad} className="ml-2">Retry</Button>
          </p>
        )}
        {isLoading ? (
          <div className="p-8 text-center space-y-3 text-(--text-muted)" role="status" aria-live="polite">
            <LoaderCircle className="w-8 h-8 mx-auto animate-spin text-(--primary)" aria-hidden="true" />
            <p className="text-sm font-medium">Loading notes…</p>
          </div>
        ) : loadError && notes.length === 0 ? (
          <div className="p-8 text-center space-y-3 text-(--text-muted)" role="alert">
            <p className="text-sm font-medium text-(--danger-text)">Notes couldn’t be loaded.</p>
            <p className="text-xs">{loadError}</p>
            <Button onClick={onRetryLoad}>Try again</Button>
          </div>
        ) : notes.length === 0 ? (
          <EmptyNotes activeView={activeView} isFiltered={Boolean(searchQuery || activeTag)} />
        ) : (
          notes.map((note) => (
            <NoteCard
              key={note.id}
              note={note}
              isSelected={selectedNoteId === note.id}
              activeView={activeView}
              activeTag={activeTag}
              searchQuery={searchQuery}
              onSelectNote={onSelectNote}
              onArchiveNote={onArchiveNote}
              onDeleteNote={onDeleteNote}
              onRestoreNote={onRestoreNote}
              onDeleteForever={onDeleteForever}
            />
          ))
        )}

        {hasNextPage && (
          <div className="p-4 text-center">
            <Button
              variant="secondary"
              size="sm"
              onClick={onLoadMore}
              isLoading={isFetchingNextPage}
              className="mx-auto"
              aria-label="Load more notes"
            >
              Load more notes
            </Button>
          </div>
        )}
      </div>

    </div>
  );
}
