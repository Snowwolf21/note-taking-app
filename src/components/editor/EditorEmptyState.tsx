'use client';

import { FileText, Plus } from 'lucide-react';
import { Button } from '@/components/ui/Button';

export function EditorEmptyState({ onNewNote }: { onNewNote: () => void }) {
  return (
    <div
      className="hidden md:flex flex-1 flex-col items-center justify-center p-8 text-center bg-(--bg-main) space-y-4"
      aria-label="No Note Selected"
    >
      <FileText className="w-10 h-10 text-(--text-muted)" aria-hidden="true" />
      <div className="space-y-1 max-w-sm">
        <h2 className="text-xl font-bold text-(--text-main)">Nothing open</h2>
        <p className="text-sm text-(--text-muted) leading-relaxed">Pick a note from the list, or start a new one.</p>
      </div>
      <Button data-opens-editor onClick={onNewNote} leftIcon={<Plus className="h-4 w-4" aria-hidden="true" />}>New note</Button>
    </div>
  );
}
