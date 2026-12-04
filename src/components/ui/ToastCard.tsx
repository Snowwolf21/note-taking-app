'use client';

import React from 'react';
import type { ToastItem, ToastType } from '@/store/useToastStore';
import { useToastTimer } from '@/hooks/useToastTimer';
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X, type LucideIcon } from 'lucide-react';
import { Button } from './Button';

const TONES: Record<ToastType, { icon: LucideIcon; color: string }> = {
  success: { icon: CheckCircle2, color: 'text-(--success-text)' },
  error: { icon: AlertCircle, color: 'text-(--danger-text)' },
  warning: { icon: AlertTriangle, color: 'text-(--warning-text)' },
  info: { icon: Info, color: 'text-(--primary)' },
};

export interface ToastCardProps {
  toast: ToastItem;
  onDismiss: (id: string) => void;
}

export function ToastCard({ toast, onDismiss }: ToastCardProps) {
  const { isExiting, progress, pause, resume, triggerExit } = useToastTimer({
    duration: toast.duration ?? 3800,
    onDismiss: () => onDismiss(toast.id),
    exitAnimationDurationMs: 280,
  });

  const { icon: Icon, color } = TONES[toast.type];

  return (
    <div
      role="status"
      onMouseEnter={pause}
      onMouseLeave={resume}
      className={`pointer-events-auto relative flex items-center justify-between gap-2 overflow-hidden rounded-xl border border-(--border-color) bg-(--bg-surface) py-1.5 pl-3.5 pr-1.5 text-(--text-main) shadow-xl ${
        isExiting ? 'motion-toast-exit' : 'motion-toast-enter'
      }`}
    >
      <div className="flex min-w-0 items-center gap-2.5 py-1.5">
        <Icon className={`h-4 w-4 shrink-0 ${color}`} aria-hidden="true" />
        <p className="text-sm font-medium leading-snug">{toast.message}</p>
      </div>

      <div className="flex shrink-0 items-center">
        {toast.action && (
          <Button
            variant="ghost"
            size="sm"
            className="text-(--primary)"
            onClick={(e) => {
              e.stopPropagation();
              toast.action?.onClick();
              triggerExit();
            }}
          >
            {toast.action.label}
          </Button>
        )}
        <Button variant="ghost" size="icon-sm" onClick={triggerExit} aria-label="Dismiss notification">
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>

      {/* Timeout Progress Bar */}
      <div className={`absolute inset-x-0 bottom-0 h-0.5 ${color}`}>
        <div className="h-full bg-current transition-all ease-linear" style={{ width: `${progress}%` }} />
      </div>
    </div>
  );
}
