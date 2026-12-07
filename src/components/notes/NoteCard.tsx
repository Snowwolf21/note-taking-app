'use client';

import { Tag, Calendar, Archive, ArchiveRestore, Trash2 } from 'lucide-react';
import { buildNoteUrl, type NotesView } from '@/lib/note-url';
import { AppLink } from '@/components/ui/AppLink';
import { Button } from '@/components/ui/Button';
import type { NoteSummary } from '@/components/NoteList';

const formatDate = (dateStr: string) => {
  try {
    return new Date(dateStr).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  } catch {
    return dateStr;
  }
};

interface NoteCardProps {
  note: NoteSummary;
  isSelected: boolean;
  activeView: NotesView;
  activeTag: string | null;
  searchQuery: string;
  onSelectNote: (id: string) => void;
  onArchiveNote: (id: string, currentArchived: boolean) => void;
  onDeleteNote: (id: string) => void;
  onRestoreNote: (id: string) => void;
  onDeleteForever: (id: string) => void;
}

/** One note in the list: a link that opens it, and its archive / restore / delete buttons. */
export function NoteCard({
  note, isSelected, activeView, activeTag, searchQuery, onSelectNote, onArchiveNote, onDeleteNote, onRestoreNote, onDeleteForever,
}: NoteCardProps) {
  const snippet = note.preview;
  return (
    <div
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
}
