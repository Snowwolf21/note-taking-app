import { ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { NoteItem } from '@/components/NoteList';
import { MarkdownPreview } from '@/components/MarkdownPreview';
import { trashExpiry } from '@/lib/trash';

interface TrashedNoteProps {
  note: NoteItem & { deletedAt: string };
  onBack: () => void;
  onRestore: (id: string) => void;
  onDeleteForever: (id: string) => void;
}

/** A note in the trash can be read, but not edited or published. */
export function TrashedNote({ note, onBack, onRestore, onDeleteForever }: TrashedNoteProps) {
  const expiry = trashExpiry(note.deletedAt).toLocaleDateString(undefined, { month: 'long', day: 'numeric' });

  return (
    <div className="flex h-full w-full flex-1 flex-col overflow-hidden bg-(--bg-main)" aria-label="Deleted note">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-(--border-color) px-3 py-2">
        <Button variant="ghost" size="icon-md" onClick={onBack} aria-label="Back to note list" className="md:hidden">
          <ArrowLeft className="h-5 w-5" aria-hidden="true" />
        </Button>
        <p className="order-last basis-full px-2 text-sm md:order-0 md:flex-1 md:basis-0 text-(--text-muted)">In the trash. Deleted forever on {expiry}.</p>
        <Button variant="ghost" className="ml-auto text-(--danger-text) hover:text-(--danger-text)" onClick={() => onDeleteForever(note.id)}>Delete forever</Button>
        <Button onClick={() => onRestore(note.id)}>Restore</Button>
      </div>
      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[72ch] px-5 pb-24 pt-6 md:pt-10">
          <h2 className="text-3xl font-bold tracking-tight text-(--text-main)">{note.title || 'Untitled'}</h2>
          <MarkdownPreview content={note.content} className="mt-6" />
        </div>
      </div>
    </div>
  );
}
