'use client';

import { reportClientError } from '@/lib/client-error-reporting';
import React, { useEffect } from 'react';
import Link from 'next/link';
import { RotateCcw, ArrowLeft, AlertCircle } from 'lucide-react';
import { Button, buttonClassName } from '@/components/ui/Button';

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
    reportClientError(error, { tags: { boundary: 'route', digest: error.digest } });
  }, [error]);

  return (
    <main
      className="min-h-dvh w-full flex items-center justify-center p-6 bg-(--bg-main) text-(--text-main)"
      style={{ fontFamily: 'var(--font-family-active, inherit)' }}
    >
      <div role="alert" className="max-w-md w-full text-center space-y-6">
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
          <Button onClick={() => reset()} className="w-full sm:w-auto">
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Try Again</span>
          </Button>

          <Link
            href="/notes"
            className={buttonClassName({ variant: 'secondary', className: 'w-full sm:w-auto' })}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to Notes</span>
          </Link>
        </div>
      </div>
    </main>
  );
}
