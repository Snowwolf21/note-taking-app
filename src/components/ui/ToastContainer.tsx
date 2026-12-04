'use client';

import React from 'react';
import { useToastStore } from '@/store/useToastStore';
import { ToastCard } from './ToastCard';

export function ToastContainer() {
  const toasts = useToastStore((state) => state.toasts);
  const dismissToast = useToastStore((state) => state.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none fixed inset-x-4 top-5 z-50 flex flex-col gap-2.5 sm:left-auto sm:right-5 sm:w-96"
    >
      {toasts.map((toast) => (
        <ToastCard
          key={toast.id}
          toast={toast}
          onDismiss={dismissToast}
        />
      ))}
    </div>
  );
}
