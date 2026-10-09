'use client';

import React from 'react';
import {
  Save,
  Eye,
  Edit3,
  Lock,
  Share2,
} from 'lucide-react';
import type { NoteItem } from '../NoteList';
import {
  SocialPublishPopover,
  type SocialDestination,
} from './SocialPublishPopover';

interface EditorHeaderProps {
  note: NoteItem | null;
  mode: 'edit' | 'preview';
  onSetMode: (mode: 'edit' | 'preview') => void;
  isGuest: boolean;
  onOpenAuth?: () => void;
  isNewNoteMode: boolean;
  isDirty: boolean;
  saving: boolean;
  title: string;
  content: string;
  onSaveDraft: () => void;
  onSaveNote: () => void;
  // Social publishing props
  socialDestinations: SocialDestination[];
  selectedDestinationIds: string[];
  socialPickerOpen: boolean;
  socialPickerPosition: { left: number; top: number } | null;
  publishingToSocial: boolean;
  socialTriggerRef: React.RefObject<HTMLButtonElement | null>;
  socialPickerRef: React.RefObject<HTMLDivElement | null>;
  onToggleSocialPicker: () => void;
  onToggleDestination: (id: string) => void;
  onToggleAllDestinations: () => void;
  allEligibleSelected: boolean;
  onPublishToSocial: () => void;
}

export function EditorHeader({
  note,
  mode,
  onSetMode,
  isGuest,
  onOpenAuth,
  isNewNoteMode,
  isDirty,
  saving,
  title,
  content,
  onSaveDraft,
  onSaveNote,
  socialDestinations,
  selectedDestinationIds,
  socialPickerOpen,
  socialPickerPosition,
  publishingToSocial,
  socialTriggerRef,
  socialPickerRef,
  onToggleSocialPicker,
  onToggleDestination,
  onToggleAllDestinations,
  allEligibleSelected,
  onPublishToSocial,
}: EditorHeaderProps) {
  return (
    <div className="px-3 py-2.5 bg-(--bg-surface) border-b border-(--border-color) flex items-center justify-between gap-2 shrink-0">
      {/* Left: Mode Switcher */}
      <div className="flex items-center space-x-2">
        <div className="flex items-center p-1 bg-(--bg-card) border border-(--border-color) rounded-xl">
          <button
            onClick={() => {
              if (isGuest) {
                onOpenAuth?.();
                return;
              }
              onSetMode('edit');
            }}
            className={`px-2.5 py-1 text-xs font-semibold rounded-lg flex items-center space-x-1 btn-interactive focus-ring ${
              mode === 'edit'
                ? 'bg-(--primary) text-(--primary-contrast) shadow-xs'
                : 'text-(--text-muted) hover:text-(--text-main)'
            }`}
            aria-label={isGuest ? 'Sign in to edit notes' : 'Edit note'}
            title={isGuest ? 'Sign in to edit notes' : 'Switch to edit mode'}
          >
            {isGuest ? <Lock className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
            <span className="text-[10px] sm:text-xs">{isGuest ? 'Sign In' : 'Edit'}</span>
          </button>
          <button
            onClick={() => onSetMode('preview')}
            aria-label="Preview note"
            aria-pressed={mode === 'preview'}
            title="Switch to preview mode"
            className={`px-2.5 py-1 text-xs font-semibold rounded-lg flex items-center space-x-1 btn-interactive focus-ring ${
              mode === 'preview'
                ? 'bg-(--primary) text-(--primary-contrast) shadow-xs'
                : 'text-(--text-muted) hover:text-(--text-main)'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span className="text-[10px] sm:text-xs">Preview</span>
          </button>
        </div>
      </div>

      {/* Right: Actions */}
      <div className="flex items-center gap-2">
        {/* Social Publishing Popover Trigger */}
        <div className="relative">
          <button
            ref={socialTriggerRef}
            type="button"
            onClick={onToggleSocialPicker}
            disabled={!note || isNewNoteMode || saving || publishingToSocial}
            className="flex p-1.5 sm:px-3 sm:py-1.5 text-xs font-bold rounded-xl btn-interactive focus-ring border border-(--border-color) bg-(--bg-card) text-(--text-main) hover:border-(--primary) items-center space-x-1.5 disabled:opacity-50"
            aria-expanded={socialPickerOpen}
            aria-haspopup="dialog"
            aria-controls="social-destination-picker"
          >
            <Share2 className="w-4 h-4" />
            <span>{publishingToSocial ? 'Publishing…' : 'Social publish'}</span>
          </button>

          <SocialPublishPopover
            isOpen={socialPickerOpen}
            position={socialPickerPosition}
            popoverRef={socialPickerRef}
            socialDestinations={socialDestinations}
            selectedDestinationIds={selectedDestinationIds}
            onToggleDestination={onToggleDestination}
            onToggleAllDestinations={onToggleAllDestinations}
            allEligibleSelected={allEligibleSelected}
            isDirty={isDirty}
            title={title}
            content={content}
            publishingToSocial={publishingToSocial}
            onPublish={onPublishToSocial}
          />
        </div>

        {/* Save as Draft */}
        <button
          onClick={onSaveDraft}
          disabled={saving || (!isDirty && !isNewNoteMode && (!note || note.isDraft))}
          className="flex px-2 py-1.5 sm:px-3 text-xs font-bold rounded-xl btn-interactive focus-ring border border-(--border-color) bg-(--bg-card) text-(--text-main) hover:border-(--primary) items-center space-x-1 disabled:opacity-50"
          aria-label={saving ? 'Saving draft...' : 'Save as Draft'}
        >
          <Save className="w-4 h-4" />
          <span className="text-[10px] sm:text-xs">{saving ? 'Saving…' : 'Draft'}</span>
        </button>

        {/* Publish / Save Note */}
        <button
          onClick={onSaveNote}
          disabled={saving || (!isDirty && !isNewNoteMode && !note?.isDraft)}
          className={`flex px-2 py-1.5 sm:px-4 text-xs font-bold rounded-xl btn-interactive focus-ring shadow-sm items-center space-x-1 transition-all ${
            isDirty
              ? 'bg-(--primary) text-(--primary-contrast) hover:opacity-90'
              : 'bg-(--bg-card) text-(--text-muted) border border-(--border-color) cursor-not-allowed'
          } disabled:opacity-50`}
          title={note?.isDraft ? 'Publish this note' : isDirty ? 'Save changes (Cmd+S)' : 'No changes to save'}
          aria-label={saving ? 'Saving note...' : note?.isDraft ? 'Publish Note' : isDirty ? 'Save Note' : 'No changes'}
        >
          <Save className="w-4 h-4" />
          <span className="text-[10px] sm:text-xs">
            {saving ? 'Saving…' : note?.isDraft ? 'Publish' : isDirty ? 'Save' : 'Saved'}
          </span>
        </button>
      </div>
    </div>
  );
}
