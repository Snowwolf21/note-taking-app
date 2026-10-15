'use client';

import React from 'react';
import type { ToastItem, ToastType } from '@/store/useToastStore';
import { useToastTimer } from '@/hooks/useToastTimer';
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from 'lucide-react';

const ICONS: Record<ToastType, React.ReactNode> = {
  success: <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />,
  error: <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />,
  warning: <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />,
  info: <Info className="w-4 h-4 text-cyan-400 shrink-0" />,
};

const TOAST_STYLES: Record<ToastType, string> = {
  success: 'border-emerald-500/30 bg-emerald-950/90 text-emerald-50 shadow-emerald-950/40',
  error: 'border-rose-500/30 bg-rose-950/90 text-rose-50 shadow-rose-950/40',
  warning: 'border-amber-500/30 bg-amber-950/90 text-amber-50 shadow-amber-950/40',
  info: 'border-cyan-500/30 bg-cyan-950/90 text-cyan-50 shadow-cyan-950/40',
};

const PROGRESS_COLORS: Record<ToastType, string> = {
  success: 'bg-emerald-400',
  error: 'bg-rose-400',
  warning: 'bg-amber-400',
  info: 'bg-cyan-400',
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

  return (
    <div
      role="status"
      onMouseEnter={pause}
      onMouseLeave={resume}
      className={`pointer-events-auto relative overflow-hidden flex items-center justify-between p-3.5 rounded-xl border shadow-xl backdrop-blur-xl transition-all ${
        isExiting ? 'motion-toast-exit' : 'motion-toast-enter'
      } ${TOAST_STYLES[toast.type]}`}
    >
      <div className="flex items-center space-x-2.5 min-w-0 pr-2">
        {ICONS[toast.type]}
        <p className="text-xs font-semibold leading-relaxed truncate">{toast.message}</p>
      </div>

      <div className="flex items-center space-x-2 shrink-0">
        {toast.action && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              toast.action?.onClick();
              triggerExit();
            }}
            className="px-2 py-0.5 text-xs font-bold rounded-md bg-white/20 hover:bg-white/30 text-white transition-colors cursor-pointer focus:outline-none focus:ring-1 focus:ring-white/40 shadow-xs"
          >
            {toast.action.label}
          </button>
        )}

        <button
          type="button"
          onClick={triggerExit}
          className="p-1 rounded-md opacity-70 hover:opacity-100 transition-opacity focus:outline-none focus:ring-1 focus:ring-white/40 cursor-pointer"
          aria-label="Dismiss notification"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Timeout Progress Bar */}
      <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-white/10 overflow-hidden">
        <div
          className={`h-full transition-all ease-linear ${PROGRESS_COLORS[toast.type]}`}
          style={{ width: `${progress}%` }}
        />
      </div>
    </div>
  );
}
