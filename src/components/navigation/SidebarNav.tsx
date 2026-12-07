'use client';

import { FileText, Archive, FilePlus2, Trash2, Tag as TagIcon, type LucideIcon } from 'lucide-react';
import { buildNoteUrl, type NotesView } from '@/lib/note-url';
import { AppLink } from '@/components/ui/AppLink';

const VIEWS: { view: NotesView; label: string; icon: LucideIcon }[] = [
  { view: 'all', label: 'All Notes', icon: FileText },
  { view: 'archived', label: 'Archived Notes', icon: Archive },
  { view: 'drafts', label: 'Drafts', icon: FilePlus2 },
  { view: 'trash', label: 'Trash', icon: Trash2 },
];

const navLinkClass = (isActive: boolean) =>
  `flex min-h-11 w-full items-center justify-between rounded-xl border px-3 text-sm font-semibold btn-interactive focus-ring ${
    isActive
      ? 'border-(--primary)/30 bg-(--primary)/15 text-(--primary)'
      : 'border-transparent text-(--text-muted) hover:bg-(--bg-surface-hover) hover:text-(--text-main)'
  }`;

const Count = ({ value }: { value: number }) => (
  <span className="rounded-full border border-(--border-color) bg-(--bg-card) px-2 py-0.5 text-xs">{value}</span>
);

export interface NoteCounts {
  all: number;
  archived: number;
  drafts: number;
  trash: number;
  tagsMap: Record<string, number>;
}

interface SidebarNavProps {
  activeView: NotesView;
  onSelectView: (view: NotesView) => void;
  tags: string[];
  activeTag: string | null;
  onSelectTag: (tag: string | null) => void;
  searchQuery: string;
  noteCounts: NoteCounts;
  onNavigate: () => void;
}

/** The note views (All, Archived, …) and the tag list, each with its count. */
export function SidebarNav({ activeView, onSelectView, tags, activeTag, onSelectTag, searchQuery, noteCounts, onNavigate }: SidebarNavProps) {
  // New notes are never drafts; that view stays for the ones people already have.
  const views = VIEWS.filter(({ view }) => view !== 'drafts' || noteCounts.drafts > 0 || activeView === 'drafts');
  return (
    <>
      <nav className="space-y-1 p-0.5" aria-label="Main Views">
        {views.map(({ view, label, icon: Icon }) => {
          const isActive = activeView === view && activeTag === null;
          return (
            <AppLink
              key={view}
              href={buildNoteUrl({ view, noteId: null, isNew: false, tag: null, search: '' })}
              onNavigate={() => { onSelectView(view); onNavigate(); }}
              aria-current={isActive ? 'page' : undefined}
              className={navLinkClass(isActive)}
            >
              <span className="flex items-center gap-3">
                <Icon className="h-4 w-4" aria-hidden="true" />
                {label}
              </span>
              <Count value={noteCounts[view]} />
            </AppLink>
          );
        })}
      </nav>

      <div className="space-y-2 pt-2 border-t border-(--border-color)">
        <div className="px-3 flex items-center justify-between text-xs font-bold uppercase tracking-wider text-(--text-muted)">
          <span className="flex items-center space-x-1.5">
            <TagIcon className="w-3.5 h-3.5 text-(--primary)" />
            <span>Tags</span>
          </span>
          <span>{tags.length}</span>
        </div>
        {tags.length === 0 ? (
          <p className="px-3 text-xs text-(--text-muted) italic">No tags added yet.</p>
        ) : (
          <div className="space-y-0.5 max-h-48 overflow-y-auto">
            {tags.map((tag) => (
              <AppLink
                key={tag}
                href={buildNoteUrl({ view: activeView, noteId: null, isNew: false, tag, search: searchQuery })}
                onNavigate={() => { onSelectTag(tag); onNavigate(); }}
                aria-current={activeTag === tag ? 'page' : undefined}
                className={navLinkClass(activeTag === tag)}
              >
                <span className="truncate">#{tag}</span>
                <Count value={noteCounts.tagsMap[tag] || 0} />
              </AppLink>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
