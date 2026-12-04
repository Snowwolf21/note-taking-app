import { AlertCircle, Check, LoaderCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { SaveStatus as Status } from '@/lib/autosave';

interface SaveStatusProps {
  status: Status;
  error: string | null;
  onRetry: () => void;
}

export function SaveStatus({ status, error, onRetry }: SaveStatusProps) {
  return (
    <div data-testid="save-status" role="status" className="flex items-center gap-1.5 text-xs text-(--text-muted)">
      {status === 'error' ? (
        <>
          <AlertCircle className="h-3.5 w-3.5 text-(--danger-text)" aria-hidden="true" />
          <span className="text-(--danger-text)">Not saved{error ? `: ${error}` : ''}. Kept on this device.</span>
          <Button variant="link" size="sm" onClick={onRetry}>Try again</Button>
        </>
      ) : status === 'pending' || status === 'saving' ? (
        <><LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /><span>Saving…</span></>
      ) : status === 'saved' ? (
        <><Check className="h-3.5 w-3.5 text-(--primary)" aria-hidden="true" /><span>Saved</span></>
      ) : null}
    </div>
  );
}
