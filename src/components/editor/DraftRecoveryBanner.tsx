'use client';

import React from 'react';
import { RotateCcw } from 'lucide-react';
import type { LocalDraftBackup } from '@/lib/draft-storage';

export interface DraftRecoveryBannerProps {
  backup: LocalDraftBackup;
  onRestore: () => void;
  onDiscard: () => void;
}

export function DraftRecoveryBanner({ backup, onRestore, onDiscard }: DraftRecoveryBannerProps) {
  const formattedTime = new Date(backup.updatedAt).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div
      role="alert"
      className="motion-fade-in mx-6 mt-4 p-3 bg-(--primary)/20 border border-(--border-color) rounded-xl text-(--text-main) text-xs flex flex-wrap items-center justify-between gap-2 shadow-sm"
    >
      <div className="flex items-center space-x-2 min-w-0">
        <RotateCcw className="w-4 h-4 text-(--primary) shrink-0" />
        <span>
          Unsaved offline changes found from{' '}
          <strong className="font-semibold">{formattedTime}</strong>.
        </span>
      </div>
      <div className="flex items-center space-x-2 shrink-0">
        <button
          type="button"
          onClick={onRestore}
          className="px-2.5 py-1 bg-(--primary)/90 text-(--primary-contrast) font-medium rounded-lg transition-colors cursor-pointer text-[11px]"
        >
          Restore
        </button>
        <button
          type="button"
          onClick={onDiscard}
          className="px-2 py-1 text-(--primary-contrast) bg-(--red-500)/30 hover:bg-(--red-500)/40 font-medium rounded-lg transition-colors cursor-pointer text-[11px]"
        >
          Discard
        </button>
      </div>
    </div>
  );
}
