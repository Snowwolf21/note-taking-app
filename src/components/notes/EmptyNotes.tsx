import { Archive, FileText, Trash2 } from 'lucide-react';
import type { NotesView } from '@/lib/note-url';

const ICONS = { trash: Trash2, archived: Archive, all: FileText, drafts: FileText };
const HINTS: Record<NotesView, string> = {
  trash: 'Notes you delete will appear here.',
  drafts: 'Drafts you save will appear here.',
  archived: 'Your notes will appear here.',
  all: 'Your notes will appear here.',
};

/** What the list shows when it has no notes: why, for this view or filter. */
export function EmptyNotes({ activeView, isFiltered }: { activeView: NotesView; isFiltered: boolean }) {
  const Icon = ICONS[activeView];
  return (
    <div className="p-8 text-center space-y-3 text-(--text-muted) my-auto">
      <Icon className="w-10 h-10 mx-auto opacity-40 text-(--primary)" />
      <p className="text-sm font-medium">No notes found.</p>
      <p className="text-xs">{isFiltered ? 'Try adjusting your search terms or clearing the tag filter.' : HINTS[activeView]}</p>
    </div>
  );
}
