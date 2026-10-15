'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { RotateCcw, ArrowLeft, AlertCircle } from 'lucide-react';

export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Keep error logging clean and unobtrusive
    console.error('Inkwell route error:', error);
  }, [error]);

  return (
    <main
      className="min-h-dvh w-full flex items-center justify-center p-6 bg-(--bg-main) text-(--text-main)"
      style={{ fontFamily: 'var(--font-family-active, inherit)' }}
      role="alert"
      aria-live="assertive"
    >
      <div className="max-w-md w-full text-center space-y-6">
        {/* Minimalist Icon Indicator */}
        <div className="mx-auto w-12 h-12 rounded-2xl bg-(--bg-card) border border-(--border-color) flex items-center justify-center text-(--text-muted) shadow-xs">
          <AlertCircle className="w-5 h-5 text-(--text-muted)" />
        </div>

        {/* Clean Typography */}
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight text-(--text-main)">
            Something interrupted Inkwell
          </h1>
          <p className="text-sm text-(--text-muted) leading-relaxed max-w-sm mx-auto">
            An unexpected error occurred while loading this view. Your saved notes and offline drafts remain safe.
          </p>
        </div>

        {/* Actions */}
        <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="w-full sm:w-auto px-5 py-2.5 bg-(--primary) text-(--primary-contrast) text-xs font-semibold rounded-xl btn-interactive focus-ring shadow-sm flex items-center justify-center space-x-2 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Try Again</span>
          </button>

          <Link
            href="/notes"
            className="w-full sm:w-auto px-5 py-2.5 bg-(--bg-card) border border-(--border-color) hover:text-(--text-main) text-(--text-muted) text-xs font-semibold rounded-xl btn-interactive focus-ring transition-colors flex items-center justify-center space-x-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to Notes</span>
          </Link>
        </div>
      </div>
    </main>
  );
}
