'use client';

import { Plus, Tag, Menu } from 'lucide-react';
import type { NotesView } from '@/lib/note-url';
import { SearchInput } from '@/components/ui/SearchInput';
import { Button } from '@/components/ui/Button';
import { TRASH_RETENTION_DAYS } from '@/lib/trash';

const VIEW_TITLES: Record<NotesView, string> = { all: 'All Notes', archived: 'Archived Notes', drafts: 'Drafts', trash: 'Trash' };

interface NoteListHeaderProps {
  activeView: NotesView;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  availableTags: string[];
  activeTag: string | null;
  onSelectTag?: (tag: string | null) => void;
  onClearTag: () => void;
  onNewNote: () => void;
  onOpenMobileSidebar: () => void;
  /** Arrow down from the search box: into the list. */
  onNavigateDown: () => void;
  /** Escape from the search box: back to the open note in the list. */
  onEscape: () => void;
}

/** Above the list: its title, search, the tag pills (small screens) and the active tag filter. */
export function NoteListHeader({
  activeView, searchQuery, onSearchChange, availableTags, activeTag, onSelectTag, onClearTag, onNewNote, onOpenMobileSidebar,
  onNavigateDown, onEscape,
}: NoteListHeaderProps) {
  return (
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
            {VIEW_TITLES[activeView]}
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
        onNavigateDown={onNavigateDown}
        onEscape={onEscape}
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
                className="pointer-events-none absolute left-0 top-0 bottom-1 w-3 bg-linear-to-r from-(--bg-surface) to-transparent opacity-0 group-hover:opacity-100 transition-opacity"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-0 top-0 bottom-1 w-4 bg-linear-to-l from-(--bg-surface) to-transparent opacity-75 group-hover:opacity-100 transition-opacity"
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
  );
}
