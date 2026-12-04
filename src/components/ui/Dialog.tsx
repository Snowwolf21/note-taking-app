'use client';

import { useId, useRef, type ReactNode, type RefObject } from 'react';
import { X, type LucideIcon } from 'lucide-react';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import { cn } from '@/lib/utils';
import { Button } from './Button';

interface DialogProps {
  title: string;
  icon: LucideIcon;
  /** Colours the icon for destructive dialogs. */
  tone?: 'default' | 'danger';
  size?: 'md' | 'lg';
  onClose: () => void;
  /** False when there is nothing to go back to, such as an expired session. */
  dismissible?: boolean;
  initialFocusRef?: RefObject<HTMLElement | null>;
  className?: string;
  children: ReactNode;
}

/** Mount it only while open. The panel scrolls, so every control stays reachable on short screens. */
export function Dialog({
  title,
  icon: Icon,
  tone = 'default',
  size = 'md',
  onClose,
  dismissible = true,
  initialFocusRef,
  className,
  children,
}: DialogProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(true, dialogRef, onClose, { initialFocusRef });

  return (
    <div
      ref={dialogRef}
      className={cn('motion-fade-in fixed inset-0 z-60 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs', className)}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
    >
      <div className={cn(
        'motion-dialog-enter max-h-full w-full space-y-5 overflow-y-auto rounded-xl border border-(--border-color) bg-(--bg-surface) p-6 shadow-2xl',
        size === 'lg' ? 'max-w-lg' : 'max-w-md',
      )}>
        <div className="flex items-center justify-between gap-2 border-b border-(--border-color) pb-3">
          <h2 id={titleId} className="flex min-w-0 items-center gap-2 text-xl font-bold text-(--text-main)">
            <Icon className={cn('h-5 w-5 shrink-0', tone === 'danger' ? 'text-(--danger-text)' : 'text-(--primary)')} aria-hidden="true" />
            <span>{title}</span>
          </h2>
          {dismissible && (
            <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close dialog">
              <X className="h-5 w-5" aria-hidden="true" />
            </Button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}
