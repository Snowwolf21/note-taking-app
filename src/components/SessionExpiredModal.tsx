'use client';

import { useRef } from 'react';
import { Clock3 } from 'lucide-react';
import { Button, Dialog } from '@/components/ui';
import { SESSION_IDLE_TIMEOUT_MINUTES } from '@/lib/session-constants';

interface SessionExpiredModalProps {
  isOpen: boolean;
  onSignIn: () => void;
}

export function SessionExpiredModal({ isOpen, onSignIn }: SessionExpiredModalProps) {
  const signInRef = useRef<HTMLButtonElement>(null);
  if (!isOpen) return null;

  return (
    <Dialog title="Your session has expired" icon={Clock3} onClose={onSignIn} dismissible={false} initialFocusRef={signInRef} className="z-70">
      <p className="text-sm leading-relaxed text-(--text-muted)">
        You were signed out because there was no activity for {SESSION_IDLE_TIMEOUT_MINUTES} minutes. Sign in again to continue.
      </p>
      <div className="flex justify-end">
        <Button ref={signInRef} onClick={onSignIn}>Sign in</Button>
      </div>
    </Dialog>
  );
}
