'use client';

import React, { useRef, useMemo } from 'react';
import { Plus, Tag, Calendar, Archive, ArchiveRestore, Trash2, FileText, Menu, LoaderCircle } from 'lucide-react';
import { buildNoteUrl, type NotesView } from '@/lib/note-url';
import { AppLink } from '@/components/ui/AppLink';
import { SearchInput } from '@/components/ui/SearchInput';
import { Button } from '@/components/ui/Button';
import { TRASH_RETENTION_DAYS } from '@/lib/trash';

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
  onRestoreNote,
  onDeleteForever,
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
              {activeView === 'trash' ? 'Trash' : activeView === 'drafts' ? 'Drafts' : activeView === 'archived' ? 'Archived Notes' : 'All Notes'}
            </h2>
          </div>
          <Button
            variant="primary"
            size="icon-md"
            onClick={onNewNote}
            className="hidden md:inline-flex lg:hidden"
            title="Create New Note (Cmd+N)"
            aria-label="Create New Note"
          >
            <Plus className="w-4 h-4" />
          </Button>
        </div>

        {activeView === 'trash' && (
          <p className="text-xs text-(--text-muted)">Notes here are deleted forever after {TRASH_RETENTION_DAYS} days.</p>
        )}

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
          <div className="relative group lg:hidden">
            <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 scrollbar-none scroll-smooth px-0.5">
              <Button size="sm" variant={activeTag === null ? 'primary' : 'secondary'} aria-pressed={activeTag === null} onClick={onClearTag} className="shrink-0">
                #All
              </Button>
              {availableTags.map((tag) => (
                <Button key={tag} size="sm" variant={activeTag === tag ? 'primary' : 'secondary'} aria-pressed={activeTag === tag} onClick={() => onSelectTag?.(tag)} className="shrink-0">
                  #{tag}
                </Button>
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
            <Button variant="link" size="sm" onClick={onClearTag}>Clear</Button>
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
          <div className="p-8 text-center space-y-3 text-(--text-muted) my-auto">
            {activeView === 'trash' ? (
              <Trash2 className="w-10 h-10 mx-auto opacity-40 text-(--primary)" />
            ) : activeView === 'archived' ? (
              <Archive className="w-10 h-10 mx-auto opacity-40 text-(--primary)" />
            ) : (
              <FileText className="w-10 h-10 mx-auto opacity-40 text-(--primary)" />
            )}
            <p className="text-sm font-medium">No notes found.</p>
            <p className="text-xs">
              {searchQuery || activeTag
                ? 'Try adjusting your search terms or clearing the tag filter.'
                : activeView === 'trash'
                ? 'Notes you delete will appear here.'
                : activeView === 'drafts'
                ? 'Drafts you save will appear here.'
                : 'Your notes will appear here.'}
            </p>
          </div>
        ) : (
          notes.map((note) => {
            const isSelected = selectedNoteId === note.id;
            const snippet = note.preview;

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
                <AppLink
                  id={`note-item-${note.id}`}
                  data-opens-editor={note.deletedAt ? undefined : true}
                  href={buildNoteUrl({ view: activeView, noteId: note.id, isNew: false, tag: activeTag, search: searchQuery })}
                  onNavigate={() => onSelectNote(note.id)}
                  className="block w-full text-left p-3.5 space-y-2 focus-ring rounded-xl pr-16"
                  aria-current={isSelected ? 'true' : undefined}
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className={`text-sm text-(--text-main) line-clamp-1 ${ isSelected ? 'font-bold' : 'font-semibold' }`}>
                      {note.title || 'Untitled Note'}
                    </h3>
                    {note.isArchived && (
                      <span className="px-1.5 py-0.5 text-[10px] uppercase font-bold rounded bg-amber-500/10 text-(--warning-text) border border-amber-500/30 shrink-0">
                        Archived
                      </span>
                    )}
                    {note.isDraft && (
                      <span className="px-1.5 py-0.5 text-[10px] uppercase font-bold rounded bg-(--primary)/10 text-(--primary) border border-(--primary)/30 shrink-0">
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
                </AppLink>

                {/* Action buttons — visible on hover or when selected */}
                <div className={`absolute top-2.5 right-2 flex flex-col gap-1 transition-opacity ${
                  isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100'
                }`}>
                  {note.deletedAt && (
                    <Button
                      variant="secondary"
                      size="icon-sm"
                      onClick={(e) => { e.stopPropagation(); onRestoreNote(note.id); }}
                      
                      title="Restore note"
                      aria-label="Restore note"
                    >
                      <ArchiveRestore className="w-4 h-4" />
                    </Button>
                  )}
                  {!note.isDraft && !note.deletedAt && (
                    <Button
                      variant="secondary"
                      size="icon-sm"
                      onClick={(e) => { e.stopPropagation(); onArchiveNote(note.id, note.isArchived); }}
                      className={note.isArchived ? 'text-(--warning-text)' : undefined}
                      title={note.isArchived ? 'Unarchive note' : 'Archive note'}
                      aria-label={note.isArchived ? 'Unarchive note' : 'Archive note'}
                    >
                      {note.isArchived
                        ? <ArchiveRestore className="w-4 h-4" />
                        : <Archive className="w-4 h-4" />}
                    </Button>
                  )}

                  {/* Delete */}
                  <Button
                    variant="secondary"
                    size="icon-sm"
                    onClick={(e) => { e.stopPropagation(); (note.deletedAt ? onDeleteForever : onDeleteNote)(note.id); }}
                    className="hover:text-(--danger-text)"
                    title={note.deletedAt ? 'Delete forever' : 'Move to trash'}
                    aria-label={note.deletedAt ? 'Delete forever' : 'Move to trash'}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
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
