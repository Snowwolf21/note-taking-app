'use client';

import React from 'react';
import { useToastStore, type ToastType } from '@/store/useToastStore';
import { CheckCircle2, AlertCircle, Info, AlertTriangle, X } from 'lucide-react';

const ICONS: Record<ToastType, React.ReactNode> = {
  success: <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />,
  error: <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />,
  warning: <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />,
  info: <Info className="w-4 h-4 text-cyan-400 shrink-0" />,
};

const BORDER_COLORS: Record<ToastType, string> = {
  success: 'border-emerald-500/30 bg-emerald-950/80 text-emerald-100',
  error: 'border-rose-500/30 bg-rose-950/80 text-rose-100',
  warning: 'border-amber-500/30 bg-amber-950/80 text-amber-100',
  info: 'border-cyan-500/30 bg-cyan-950/80 text-cyan-100',
};

export function ToastContainer() {
  const toasts = useToastStore((state) => state.toasts);
  const dismissToast = useToastStore((state) => state.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="fixed bottom-4 right-4 z-50 flex flex-col space-y-2 pointer-events-none max-w-sm w-full px-4 sm:px-0"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className={`pointer-events-auto flex items-center justify-between p-3.5 rounded-xl border shadow-xl backdrop-blur-md transition-all duration-200 animate-in fade-in slide-in-from-bottom-2 ${
            BORDER_COLORS[toast.type]
          }`}
        >
          <div className="flex items-center space-x-2.5 min-w-0 pr-2">
            {ICONS[toast.type]}
            <p className="text-xs font-medium leading-relaxed truncate">{toast.message}</p>
          </div>
          <button
            onClick={() => dismissToast(toast.id)}
            className="p-1 rounded-md opacity-70 hover:opacity-100 transition-opacity focus:outline-none focus:ring-1 focus:ring-white/40"
            aria-label="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
