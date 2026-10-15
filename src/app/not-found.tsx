import React from 'react';
import Link from 'next/link';
import { FileQuestion, ArrowLeft } from 'lucide-react';

export default function NotFound() {
  return (
    <main
      className="min-h-dvh w-full flex items-center justify-center p-6 bg-(--bg-main) text-(--text-main)"
      style={{ fontFamily: 'var(--font-family-active, inherit)' }}
      role="region"
      aria-label="Page Not Found"
    >
      <div className="max-w-md w-full text-center space-y-6">
        {/* Minimalist Icon Indicator */}
        <div className="mx-auto w-12 h-12 rounded-2xl bg-(--bg-card) border border-(--border-color) flex items-center justify-center text-(--text-muted) shadow-xs">
          <FileQuestion className="w-5 h-5 text-(--text-muted)" />
        </div>

        {/* Clean Typography */}
        <div className="space-y-2">
          <h1 className="text-4xl md:text-6xl font-bold tracking-tight text-(--text-main)">
            404
          </h1>
          <h2 className="text-2xl font-bold tracking-tight text-(--text-main)">
            Page not found
          </h2>
          <p className="text-sm text-(--text-muted) leading-relaxed max-w-sm mx-auto">
            The note or page you’re looking for doesn’t exist or may have been moved.
          </p>
        </div>

        {/* Action Button */}
        <div className="pt-2 flex justify-center">
          <Link
            href="/notes"
            className="px-5 py-2.5 bg-(--primary) text-(--primary-contrast) text-xs font-semibold rounded-xl btn-interactive focus-ring shadow-sm flex items-center justify-center space-x-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to Notes</span>
          </Link>
        </div>
      </div>
    </main>
  );
}
