'use client';

import React from 'react';
import { AlertCircle, RotateCcw } from 'lucide-react';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen w-full flex items-center justify-center p-6 bg-[#0f172a] text-[#f8fafc] font-sans antialiased">
        <div className="max-w-md w-full bg-[#1e293b] border border-[#334155] rounded-2xl p-8 shadow-2xl space-y-6 text-center">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400">
            <AlertCircle className="w-7 h-7" />
          </div>

          <div className="space-y-2">
            <h1 className="text-xl font-bold">Application Error</h1>
            <p className="text-xs text-[#94a3b8] leading-relaxed">
              Inkwell hit a critical error. Try reloading the application.
            </p>
          </div>

          <button
            onClick={() => reset()}
            className="w-full py-2.5 px-4 bg-[#06b6d4] text-[#0f172a] text-xs font-bold rounded-xl flex items-center justify-center space-x-2 cursor-pointer hover:bg-[#0891b2] transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reload Application</span>
          </button>
        </div>
      </body>
    </html>
  );
}
