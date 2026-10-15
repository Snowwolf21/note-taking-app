'use client';

import React from 'react';
import { Save } from 'lucide-react';
import type { NoteItem } from '../NoteList';

export interface EditorActionFooterProps {
  note: NoteItem | null;
  isNewNoteMode: boolean;
  isDirty: boolean;
  saving: boolean;
  onSaveDraft: () => void;
  onSaveNote: () => void;
}

export function EditorActionFooter({
  note,
  isNewNoteMode,
  isDirty,
  saving,
  onSaveDraft,
  onSaveNote,
}: EditorActionFooterProps) {
  const isDraftDisabled = saving || (!isDirty && !isNewNoteMode && (!note || note.isDraft));
  const isSaveDisabled = saving || (!isDirty && !isNewNoteMode && !note?.isDraft);

  const saveButtonTitle = note?.isDraft
    ? 'Publish this note'
    : isDirty
    ? 'Save changes (Cmd+S)'
    : 'No changes to save';

  const saveButtonAriaLabel = saving
    ? 'Saving note...'
    : note?.isDraft
    ? 'Publish Note'
    : isDirty
    ? 'Save Note'
    : 'No changes';

  const saveButtonLabel = saving
    ? 'Saving…'
    : note?.isDraft
    ? 'Publish'
    : isDirty
    ? 'Save'
    : 'Saved';

  return (
    <div className="flex justify-end items-center gap-3 pt-2">
      {/* Save as Draft */}
      <button
        type="button"
        onClick={onSaveDraft}
        disabled={isDraftDisabled}
        className="flex px-3 py-2 text-xs font-bold rounded-xl btn-interactive focus-ring border border-(--border-color) bg-(--bg-card) text-(--text-main) hover:border-(--primary) items-center space-x-1.5 disabled:opacity-50"
        aria-label={saving ? 'Saving draft...' : 'Save as Draft'}
      >
        <Save className="w-4 h-4" />
        <span>{saving ? 'Saving…' : 'Save Draft'}</span>
      </button>

      {/* Publish / Save Note */}
      <button
        type="button"
        onClick={onSaveNote}
        disabled={isSaveDisabled}
        className={`flex px-4 py-2 text-xs font-bold rounded-xl btn-interactive focus-ring shadow-sm items-center space-x-1.5 transition-all ${
          isDirty
            ? 'bg-(--primary) text-(--primary-contrast) hover:opacity-90'
            : 'bg-(--bg-card) text-(--text-muted) border border-(--border-color) cursor-not-allowed'
        } disabled:opacity-50`}
        title={saveButtonTitle}
        aria-label={saveButtonAriaLabel}
      >
        <Save className="w-4 h-4" />
        <span>{saveButtonLabel}</span>
      </button>
    </div>
  );
}
