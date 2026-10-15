'use client';

import React from 'react';
import { Calendar, Plus } from 'lucide-react';

export interface EditorEmptyStateProps {
  isGuest?: boolean;
  onOpenAuth?: () => void;
}

export function EditorEmptyState({ isGuest = false, onOpenAuth }: EditorEmptyStateProps) {
  const handleCreateClick = () => {
    if (isGuest) {
      onOpenAuth?.();
      return;
    }
    // Trigger new note via focus
    const newBtn = document.querySelector('button[title*="Cmd+N"]') as HTMLButtonElement;
    newBtn?.click();
  };

  return (
    <div
      className="hidden md:flex flex-1 flex-col items-center justify-center p-8 text-center bg-(--bg-main) space-y-4"
      aria-label="No Note Selected"
    >
      <div className="p-4 bg-(--bg-surface) border border-(--border-color) rounded-2xl shadow-sm text-(--primary)">
        <Calendar className="w-10 h-10" />
      </div>
      <div className="space-y-1 max-w-sm">
        <h2 className="text-xl font-bold text-(--text-main)">Select a note to view</h2>
        <p className="text-xs text-(--text-muted) leading-relaxed">
          Choose a note from the list on the left or create a new note to start capturing your ideas.
        </p>
      </div>
      <button
        onClick={handleCreateClick}
        className="px-4 py-2 bg-(--primary) text-(--primary-contrast) text-xs font-bold rounded-xl btn-interactive focus-ring shadow-sm flex items-center space-x-2"
      >
        <Plus className="w-4 h-4" />
        <span>{isGuest ? 'Sign In to Create Note' : 'Create New Note'}</span>
      </button>
    </div>
  );
}
