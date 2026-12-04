import { AlertCircle, CheckCircle2 } from 'lucide-react';

export interface FormStatus {
  kind: 'error' | 'success';
  text: string;
}

/** The single result of submitting a form. Announced by screen readers. */
export function FormMessage({ status }: { status: FormStatus | null }) {
  if (!status) return null;
  const isError = status.kind === 'error';
  const Icon = isError ? AlertCircle : CheckCircle2;
  const color = isError ? 'text-(--danger-text)' : 'text-(--success-text)';

  return (
    <div role={isError ? 'alert' : 'status'} className={`flex items-center gap-2 rounded-xl border border-current/30 bg-current/10 p-3 text-sm ${color}`}>
      <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
      <span>{status.text}</span>
    </div>
  );
}
