'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { AlertCircle, RotateCcw, Home } from 'lucide-react';

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Unhandled route error in Inkwell:', error);
  }, [error]);

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-6 bg-(--bg-main) text-(--text-main)">
      <div className="max-w-md w-full bg-(--bg-surface) border border-(--border-color) rounded-2xl p-6 sm:p-8 shadow-2xl space-y-6 text-center">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400">
          <AlertCircle className="w-7 h-7" />
        </div>

        <div className="space-y-2">
          <h1 className="text-xl font-bold text-(--text-main)">Something went wrong</h1>
          <p className="text-xs text-(--text-muted) leading-relaxed">
            Inkwell encountered an unexpected error while loading this page. Your notes and drafts remain safe in storage.
          </p>
        </div>

        {error.message && (
          <div className="p-3 bg-(--bg-main) rounded-xl border border-(--border-color) text-[11px] text-(--text-muted) font-mono text-left max-h-24 overflow-y-auto">
            {error.message}
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
          <button
            onClick={() => reset()}
            className="flex-1 py-2.5 px-4 bg-(--primary) text-(--primary-contrast) text-xs font-bold rounded-xl btn-interactive focus-ring flex items-center justify-center space-x-2"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Try Again</span>
          </button>
          <Link
            href="/notes"
            className="flex-1 py-2.5 px-4 bg-(--bg-surface-hover) hover:bg-(--border-color) text-(--text-main) text-xs font-semibold rounded-xl transition-colors flex items-center justify-center space-x-2"
          >
            <Home className="w-4 h-4" />
            <span>Back to Notes</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
