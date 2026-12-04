import { FileQuestion } from 'lucide-react';
import { Button } from '@/components/ui/Button';

interface NoteUnavailableProps {
  isMissing: boolean;
  onBack: () => void;
  onRetry: () => void;
}

/** Shown on every screen size, so a stale link never leads to a blank page. */
export function NoteUnavailable({ isMissing, onBack, onRetry }: NoteUnavailableProps) {
  return (
    <div role="alert" className="flex flex-1 flex-col items-center justify-center gap-4 bg-(--bg-main) p-8 text-center">
      <FileQuestion className="h-10 w-10 text-(--text-muted)" aria-hidden="true" />
      <div className="max-w-sm space-y-1">
        <h2 className="text-xl font-bold text-(--text-main)">
          {isMissing ? 'We couldn’t find this note' : 'This note didn’t load'}
        </h2>
        <p className="text-sm text-(--text-muted)">
          {isMissing ? 'It may have been deleted, or it belongs to another account.' : 'Check your connection and try again.'}
        </p>
      </div>
      <div className="flex gap-2">
        {!isMissing && (
          <Button variant="secondary" onClick={onRetry}>Try again</Button>
        )}
        <Button onClick={onBack}>Back to notes</Button>
      </div>
    </div>
  );
}
