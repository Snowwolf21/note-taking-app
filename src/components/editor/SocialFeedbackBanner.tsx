'use client';

import React from 'react';
import type { SocialPublishResult } from './SocialPublishPopover';

export interface SocialFeedbackBannerProps {
  results: SocialPublishResult[];
  error: string | null;
}

export function SocialFeedbackBanner({ results, error }: SocialFeedbackBannerProps) {
  if (results.length === 0 && !error) return null;

  return (
    <>
      {results.length > 0 && (
        <div
          className="mx-6 mt-4 p-3 bg-(--bg-surface) border border-(--border-color) rounded-xl space-y-1 text-xs"
          role="status"
        >
          {results.map((result) => (
            <p
              key={result.accountId}
              className={result.status === 'PUBLISHED' ? 'text-(--success-text)' : 'text-(--warning-text)'}
            >
              <strong>{result.displayName}:</strong> {result.message}
            </p>
          ))}
        </div>
      )}

      {error && (
        <div
          className="mx-6 mt-4 p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-(--danger-text) text-xs font-semibold"
          role="alert"
        >
          {error}
        </div>
      )}
    </>
  );
}
