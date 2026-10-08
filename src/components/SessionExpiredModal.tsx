'use client';

import { useRef } from 'react';
import { Clock3 } from 'lucide-react';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import { SESSION_IDLE_TIMEOUT_MINUTES } from '@/lib/session-constants';

interface SessionExpiredModalProps {
  isOpen: boolean;
  onSignIn: () => void;
}

export function SessionExpiredModal({ isOpen, onSignIn }: SessionExpiredModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const signInRef = useRef<HTMLButtonElement>(null);
  useDialogFocus(isOpen, dialogRef, onSignIn, { initialFocusRef: signInRef });

  if (!isOpen) return null;

  return (
    <div
      ref={dialogRef}
      className="motion-fade-in fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-expired-title"
      tabIndex={-1}
    >
      <div className="motion-dialog-enter w-full max-w-md space-y-5 rounded-xl border border-(--border-color) bg-(--bg-surface) p-6 shadow-2xl">
        <div className="flex items-center gap-3">
          <span className="rounded-lg bg-(--primary)/10 p-2 text-(--primary)">
            <Clock3 className="h-6 w-6" aria-hidden="true" />
          </span>
          <h2 id="session-expired-title" className="text-lg font-bold text-(--text-main)">
            Your session has expired
          </h2>
        </div>
        <p className="text-sm leading-relaxed text-(--text-muted)">
          You were signed out because there was no activity for {SESSION_IDLE_TIMEOUT_MINUTES} minutes. Sign in again to continue.
        </p>
        <div className="flex justify-end">
          <button
            ref={signInRef}
            type="button"
            onClick={onSignIn}
            className="rounded-lg bg-(--primary) px-4 py-2 text-sm font-semibold text-(--primary-contrast) transition hover:bg-(--primary-hover) focus-ring"
          >
            Sign in
          </button>
        </div>
      </div>
    </div>
  );
}
