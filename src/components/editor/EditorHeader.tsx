'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  Save,
  Eye,
  Edit3,
  Lock,
  Share2,
  Download,
  FileText,
  Copy,
  ChevronDown,
  Maximize2,
  Minimize2,
} from 'lucide-react';
import type { NoteItem } from '../NoteList';
import {
  SocialPublishPopover,
  type SocialDestination,
} from './SocialPublishPopover';
import { calculateReadingMetrics, downloadNoteFile } from '@/lib/markdown-tools';
import { toast } from '@/store/useToastStore';
import { useAppStore } from '@/store/useAppStore';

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
  const [exportOpen, setExportOpen] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);
  const metrics = calculateReadingMetrics(content);

  const isZenMode = useAppStore((state) => state.isZenMode);
  const toggleZenMode = useAppStore((state) => state.toggleZenMode);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleZenMode();
        toast.info(isZenMode ? 'Exited Zen Mode' : 'Entered Zen Mode');
      } else if (e.key === 'Escape' && isZenMode) {
        if (!exportOpen && !socialPickerOpen) {
          e.preventDefault();
          toggleZenMode();
          toast.info('Exited Zen Mode');
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleZenMode, isZenMode, exportOpen, socialPickerOpen]);

  useEffect(() => {
    if (!exportOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [exportOpen]);

  const handleCopyText = async () => {
    setExportOpen(false);
    try {
      await navigator.clipboard.writeText(content);
      toast.success('Note content copied to clipboard');
    } catch {
      toast.error('Could not copy to clipboard');
    }
  };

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

      {/* Center: Reading Metrics */}
      <div className="hidden md:flex items-center space-x-2 text-[11px] text-(--text-muted) select-none">
        <span>{metrics.words} words</span>
        <span>·</span>
        <span>{metrics.characters} chars</span>
        <span>·</span>
        <span>{metrics.readingTimeMinutes} min read</span>
      </div>

      {/* Right: Actions */}
      <div className="flex items-center gap-2">
        {/* Zen Mode Toggle */}
        <button
          type="button"
          onClick={() => {
            toggleZenMode();
            toast.info(isZenMode ? 'Exited Zen Mode' : 'Entered Zen Mode (distraction-free)');
          }}
          className={`flex p-1.5 sm:px-2.5 sm:py-1.5 text-xs font-bold rounded-xl btn-interactive focus-ring border transition-colors items-center space-x-1 ${
            isZenMode
              ? 'bg-(--primary)/15 text-(--primary) border-(--primary)/40'
              : 'border-(--border-color) bg-(--bg-card) text-(--text-muted) hover:text-(--text-main) hover:border-(--primary)'
          }`}
          aria-label={isZenMode ? 'Exit Zen Mode (Esc)' : 'Enter Zen Mode (Cmd+Shift+F)'}
          aria-pressed={isZenMode}
          title={isZenMode ? 'Exit Zen Mode (Esc or Cmd+Shift+F)' : 'Distraction-free Zen Mode (Cmd+Shift+F)'}
        >
          {isZenMode ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          <span className="hidden sm:inline">{isZenMode ? 'Exit Zen' : 'Zen'}</span>
        </button>

        {/* Note Export Dropdown */}
        <div className="relative" ref={exportRef}>
          <button
            type="button"
            onClick={() => setExportOpen((open) => !open)}
            disabled={!content.trim()}
            className="flex p-1.5 sm:px-2.5 sm:py-1.5 text-xs font-bold rounded-xl btn-interactive focus-ring border border-(--border-color) bg-(--bg-card) text-(--text-main) hover:border-(--primary) items-center space-x-1 disabled:opacity-50"
            aria-expanded={exportOpen}
            aria-haspopup="menu"
            title="Export or download note"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Export</span>
            <ChevronDown className="w-3 h-3 text-(--text-muted)" />
          </button>

          {exportOpen && (
            <div
              role="menu"
              className="absolute right-0 top-full mt-1.5 w-48 bg-(--bg-card) border border-(--border-color) rounded-xl shadow-xl z-50 p-1.5 space-y-0.5 animate-in fade-in zoom-in-95 text-xs"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setExportOpen(false);
                  downloadNoteFile(title, content, 'markdown');
                  toast.success('Downloaded as Markdown (.md)');
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-(--bg-surface-hover) text-(--text-main) flex items-center space-x-2 transition-colors cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span>Markdown (.md)</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setExportOpen(false);
                  downloadNoteFile(title, content, 'text');
                  toast.success('Downloaded as Plain Text (.txt)');
                }}
                className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-(--bg-surface-hover) text-(--text-main) flex items-center space-x-2 transition-colors cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>Plain Text (.txt)</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={handleCopyText}
                className="w-full text-left px-2.5 py-1.5 rounded-lg hover:bg-(--bg-surface-hover) text-(--text-main) flex items-center space-x-2 transition-colors border-t border-(--border-color)/50 mt-1 pt-1 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>Copy to Clipboard</span>
              </button>
            </div>
          )}
        </div>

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
