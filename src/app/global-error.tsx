'use client';

import { reportClientError } from '@/lib/client-error-reporting';
import React, { useEffect } from 'react';
import { RotateCcw, AlertCircle } from 'lucide-react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Inkwell root layout error:', error);
    reportClientError(error, { tags: { boundary: 'root', digest: error.digest } });
  }, [error]);

  return (
    <html lang="en">
      <body
        className="min-h-dvh w-full flex items-center justify-center p-6 bg-[#0f172a] text-[#f8fafc] font-sans antialiased m-0"
        style={{
          backgroundColor: '#0c0f17',
          color: '#f1f5f9',
          fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        }}
      >
        <main className="max-w-md w-full text-center space-y-6" role="alert">
          {/* Minimalist Icon Badge */}
          <div
            className="mx-auto w-12 h-12 rounded-2xl flex items-center justify-center"
            style={{
              backgroundColor: '#181d29',
              border: '1px solid #283042',
              color: '#94a3b8',
            }}
          >
            <AlertCircle className="w-5 h-5 text-slate-400" />
          </div>

          {/* Clean Typography */}
          <div className="space-y-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-100">
              Something interrupted Inkwell
            </h1>
            <p className="text-sm text-slate-400 leading-relaxed max-w-sm mx-auto">
              A critical application error occurred. Your notes and offline drafts remain safe in storage.
            </p>
          </div>

          {/* Retry Action */}
          <div className="pt-2 flex justify-center">
            <button
              type="button"
              onClick={() => reset()}
              className="px-5 py-2.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold rounded-xl transition-all shadow-sm flex items-center justify-center space-x-2 cursor-pointer focus:outline-none focus:ring-2 focus:ring-cyan-400/50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reload Application</span>
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
