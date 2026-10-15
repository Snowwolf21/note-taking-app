'use client';

import React, { useRef, useMemo } from 'react';
import { Plus, Tag, Calendar, Archive, ArchiveRestore, Trash2, FileText, Menu, LoaderCircle } from 'lucide-react';
import type { NotesView } from '@/store/useAppStore';
import { SearchInput } from '@/components/ui/SearchInput';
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
}

interface NoteListProps {
  notes: NoteItem[];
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
  hasNextPage?: boolean;
  isFetchingNextPage?: boolean;
  onLoadMore?: () => void;
}

export function NoteList({
  notes,
  tags,
  isLoading,
  loadError,
  onRetryLoad,
  selectedNoteId,
  onSelectNote,
  searchQuery,
  onSearchChange,
  activeTag,
  onSelectTag,
  onClearTag,
  activeView,
  onNewNote,
  onOpenMobileSidebar,
  isNewNoteMode = false,
  onArchiveNote,
  onDeleteNote,
  hasNextPage = false,
  isFetchingNextPage = false,
  onLoadMore,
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

  // Keyboard Arrow Key & Vim Navigation (Up/Down / j/k) within note list
  const handleListKeyDown = (e: React.KeyboardEvent) => {
    if (notes.length === 0) return;
    const currentIndex = notes.findIndex((n) => n.id === selectedNoteId);

    if (e.key === 'ArrowDown' || e.key === 'j') {
      e.preventDefault();
      const nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % notes.length;
      const targetNote = notes[nextIndex];
      if (targetNote) {
        onSelectNote(targetNote.id);
        scrollNoteIntoView(targetNote.id);
      }
    } else if (e.key === 'ArrowUp' || e.key === 'k') {
      e.preventDefault();
      const prevIndex = currentIndex <= 0 ? notes.length - 1 : currentIndex - 1;
      const targetNote = notes[prevIndex];
      if (targetNote) {
        onSelectNote(targetNote.id);
        scrollNoteIntoView(targetNote.id);
      }
    } else if (e.key === 'Enter') {
      if (selectedNoteId) {
        scrollNoteIntoView(selectedNoteId);
      } else if (notes[0]) {
        onSelectNote(notes[0].id);
        scrollNoteIntoView(notes[0].id);
      }
    }
  };

  const formatDate = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    } catch {
      return dateStr;
    }
  };

  return (
    <div
      className={`motion-fade-up w-full md:w-80 xl:w-96 bg-(--bg-surface) border-r border-(--border-color) flex-col h-full shrink-0 relative ${
        selectedNoteId !== null || isNewNoteMode ? 'hidden md:flex' : 'flex'
      }`}
      aria-label="Notes Directory"
    >
      {/* Header section with search and title */}
      <div className="p-4 space-y-3 border-b border-(--border-color)">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Button
              variant="secondary"
              size="icon-sm"
              onClick={onOpenMobileSidebar}
              className="lg:hidden"
              aria-label="Open sidebar drawer"
              title="Open navigation menu"
            >
              <Menu className="w-5 h-5 text-(--primary)" />
            </Button>
            <h2 className="text-xl font-bold text-(--text-main) capitalize">
              {activeView === 'drafts' ? 'Drafts' : activeView === 'archived' ? 'Archived Notes' : 'All Notes'}
            </h2>
          </div>
          <Button
            variant="primary"
            size="icon-md"
            onClick={onNewNote}
            title="Create New Note (Cmd+N)"
            aria-label="Create New Note"
          >
            <Plus className="w-4 h-4" />
          </Button>
        </div>

        {/* Real-time Search Input */}
        <SearchInput
          value={searchQuery}
          onChange={onSearchChange}
          placeholder="Search notes... (/)"
          aria-label="Search notes by title, tag, or content"
          onNavigateDown={() => {
            if (notes.length > 0) {
              const targetId = selectedNoteId || notes[0].id;
              onSelectNote(targetId);
              scrollNoteIntoView(targetId);
            }
          }}
          onEscape={() => {
            if (selectedNoteId) {
              scrollNoteIntoView(selectedNoteId);
            }
          }}
        />

        {/* Horizontal Scrollable Tag Pills Bar with scroll fade indicators */}
        {availableTags.length > 0 && (
          <div className="relative group">
            <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 scrollbar-none scroll-smooth px-0.5">
              <button
                onClick={onClearTag}
                className={`px-2.5 py-1 text-xs font-semibold rounded-lg shrink-0 btn-interactive focus-ring transition-colors ${
                  activeTag === null
                    ? 'bg-(--primary) text-(--primary-contrast) shadow-xs'
                    : 'bg-(--bg-card) text-(--text-muted) border border-(--border-color) hover:text-(--text-main)'
                }`}
              >
                #All
              </button>
              {availableTags.map((tag) => (
                <button
                  key={tag}
                  onClick={() => (onSelectTag ? onSelectTag(tag) : null)}
                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg shrink-0 btn-interactive focus-ring transition-colors ${
                    activeTag === tag
                      ? 'bg-(--primary) text-(--primary-contrast) shadow-xs'
                      : 'bg-(--bg-card) text-(--text-muted) border border-(--border-color) hover:text-(--text-main)'
                  }`}
                >
                  #{tag}
                </button>
              ))}
            </div>

            {/* Subtle Gradient Indicators for Horizontal Overflow */}
            {availableTags.length > 4 && (
              <>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute left-0 top-0 bottom-1 w-3 bg-gradient-to-r from-(--bg-surface) to-transparent opacity-0 group-hover:opacity-100 transition-opacity"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute right-0 top-0 bottom-1 w-4 bg-gradient-to-l from-(--bg-surface) to-transparent opacity-75 group-hover:opacity-100 transition-opacity"
                />
              </>
            )}
          </div>
        )}

        {/* Active Tag Filter Indicator */}
        {activeTag && (
          <div className="flex items-center justify-between px-3 py-1.5 bg-(--primary)/10 border border-(--primary)/30 rounded-lg text-xs">
            <span className="flex items-center space-x-1 font-semibold text-(--primary)">
              <Tag className="w-3.5 h-3.5" />
              <span>Tag filter: #{activeTag}</span>
            </span>
            <button
              onClick={onClearTag}
              className="text-(--primary) hover:underline btn-interactive focus-ring text-xs font-bold"
            >
              Clear
            </button>
          </div>
        )}
      </div>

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
          <p className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-400" role="alert">
            Notes could not be refreshed: {loadError}
            <button type="button" onClick={onRetryLoad} className="ml-2 font-bold underline focus-ring">
              Retry
            </button>
          </p>
        )}
        {isLoading ? (
          <div className="p-8 text-center space-y-3 text-(--text-muted)" role="status" aria-live="polite">
            <LoaderCircle className="w-8 h-8 mx-auto animate-spin text-(--primary)" aria-hidden="true" />
            <p className="text-sm font-medium">Loading notes…</p>
          </div>
        ) : loadError && notes.length === 0 ? (
          <div className="p-8 text-center space-y-3 text-(--text-muted)" role="alert">
            <p className="text-sm font-medium text-red-400">Notes couldn’t be loaded.</p>
            <p className="text-xs">{loadError}</p>
            <button
              type="button"
              onClick={onRetryLoad}
              className="px-3 py-2 rounded-lg bg-(--primary) text-(--primary-contrast) text-xs font-semibold focus-ring"
            >
              Try again
            </button>
          </div>
        ) : notes.length === 0 ? (
          <div className="p-8 text-center space-y-3 text-(--text-muted) my-auto">
            {activeView === 'archived' ? (
              <Archive className="w-10 h-10 mx-auto opacity-40 text-(--primary)" />
            ) : (
              <FileText className="w-10 h-10 mx-auto opacity-40 text-(--primary)" />
            )}
            <p className="text-sm font-medium">No notes found.</p>
            <p className="text-xs">
              {searchQuery || activeTag
                ? 'Try adjusting your search terms or clearing the tag filter.'
                : activeView === 'drafts'
                ? 'Drafts you save will appear here.'
                : 'Click "Create New Note" to start writing!'}
            </p>
          </div>
        ) : (
          notes.map((note) => {
            const isSelected = selectedNoteId === note.id;
            const snippet = note.content.replace(/[#*`_]/g, '').slice(0, 80);

            return (
              <div
                key={note.id}
                className={`group relative rounded-xl border transition-all duration-200 hover:-translate-y-0.5 ${
                  isSelected
                    ? 'border-(--primary) bg-(--primary)/10 ring-1 ring-(--primary) shadow-sm'
                    : 'border-(--border-color) bg-(--bg-card) hover:bg-(--bg-surface-hover)'
                }`}
                aria-label={note.title || 'Untitled Note'}
              >
                {/* Clickable note body */}
                <button
                  id={`note-item-${note.id}`}
                  onClick={() => onSelectNote(note.id)}
                  className="w-full text-left p-3.5 space-y-2 focus-ring rounded-xl pr-16"
                  aria-current={isSelected ? 'true' : undefined}
                  aria-selected={isSelected}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className={`text-sm text-(--text-main) line-clamp-1 ${ isSelected ? 'font-bold' : 'font-semibold' }`}>
                      {note.title || 'Untitled Note'}
                    </h3>
                    {note.isArchived && (
                      <span className="px-1.5 py-0.5 text-[10px] uppercase font-bold rounded bg-amber-500/10 text-amber-500 border border-amber-500/30 shrink-0">
                        Archived
                      </span>
                    )}
                    {note.isDraft && (
                      <span className="px-1.5 py-0.5 text-[10px] uppercase font-bold rounded bg-sky-500/10 text-sky-500 border border-sky-500/30 shrink-0">
                        Draft
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-(--text-muted) line-clamp-2 leading-relaxed">
                    {snippet || 'Empty note content...'}
                  </p>

                  <div className="flex items-center justify-between text-[11px] text-(--text-muted) pt-1">
                    <div className="flex items-center space-x-1.5">
                      <Calendar className="w-3 h-3" />
                      <span>{formatDate(note.updatedAt)}</span>
                    </div>
                    {Array.isArray(note.tags) && note.tags.length > 0 && (
                      <div className="flex items-center space-x-1">
                        <Tag className="w-3 h-3 text-(--primary)" />
                        <span className="truncate max-w-24 font-medium text-(--text-main)">
                          {note.tags.join(', ')}
                        </span>
                      </div>
                    )}
                  </div>
                </button>

                {/* Action buttons — visible on hover or when selected */}
                <div className={`absolute top-2.5 right-2 flex flex-col gap-1 transition-opacity ${
                  isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
                }`}>
                  {!note.isDraft && (
                    <button
                      onClick={(e) => { e.stopPropagation(); onArchiveNote(note.id, note.isArchived); }}
                      className={`p-1.5 rounded-lg border btn-interactive focus-ring ${
                        note.isArchived
                          ? 'bg-amber-500/15 text-amber-500 border-amber-500/30 hover:bg-amber-500/25'
                          : 'bg-(--bg-surface) text-(--text-muted) border-(--border-color) hover:text-amber-500 hover:border-amber-500/40'
                      }`}
                      title={note.isArchived ? 'Unarchive note' : 'Archive note'}
                      aria-label={note.isArchived ? 'Unarchive note' : 'Archive note'}
                    >
                      {note.isArchived
                        ? <ArchiveRestore className="w-3 h-3 md:w-4 md:h-4" />
                        : <Archive className="w-3 h-3 md:w-4 md:h-4" />}
                    </button>
                  )}

                  {/* Delete */}
                  <button
                    onClick={(e) => { e.stopPropagation(); onDeleteNote(note.id); }}
                    className="p-1.5 rounded-lg border bg-(--danger)/50 text-(--danger-contrast) border-(--danger) hover:bg-(--danger-hover) hover:border-(--danger-hover) btn-interactive focus-ring"
                    title="Delete note"
                    aria-label="Delete note"
                  >
                    <Trash2 className="w-3 h-3 md:w-4 md:h-4" />
                  </button>
                </div>
              </div>
            );
          })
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
