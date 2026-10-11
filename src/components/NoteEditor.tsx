'use client';

import React, { forwardRef, useState, useEffect, useLayoutEffect, useRef, useMemo, useImperativeHandle } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Calendar,
  ArrowLeft,
  Plus,
  RotateCcw,
} from 'lucide-react';

import type { NoteItem } from './NoteList';
import { MarkdownPreview } from './MarkdownPreview';
import {
  EditorHeader,
  TagManager,
  MarkdownToolbar,
  type SocialDestination,
  type SocialPublishResult,
} from './editor';
import { applyMarkdownAction } from '@/lib/markdown-tools';
import {
  saveDraftBackup,
  getDraftBackup,
  clearDraftBackup,
  isBackupNewer,
  type LocalDraftBackup,
} from '@/lib/draft-storage';
import { toast } from '@/store/useToastStore';
import { useAppStore } from '@/store/useAppStore';

interface NoteEditorProps {
  note: NoteItem | null;
  onSaveNote: (updated: { id?: string; title: string; content: string; tags: string[]; isArchived: boolean; isDraft: false }) => Promise<void>;
  onSaveDraft: (updated: { id?: string; title: string; content: string; tags: string[]; isArchived: false; isDraft: true }) => Promise<NoteItem>;
  onDraftSaved: (note: NoteItem) => void;
  onArchiveToggle: (id: string, currentArchived: boolean) => Promise<void>;
  onDeleteNote: (id: string) => void;
  onPublishToSocial: (noteId: string, accountIds: string[]) => Promise<SocialPublishResult[]>;
  onBackMobile: () => void;
  onOpenMobileSidebar?: () => void;
  isNewNoteMode?: boolean;
  isGuest?: boolean;
  onOpenAuth?: () => void;
}

export interface NoteEditorHandle {
  saveDraftIfDirty: () => Promise<boolean>;
}

export const NoteEditor = forwardRef<NoteEditorHandle, NoteEditorProps>(function NoteEditor({
  note,
  onSaveNote,
  onSaveDraft,
  onDraftSaved,
  onArchiveToggle,
  onDeleteNote,
  onPublishToSocial,
  onBackMobile,
  onOpenMobileSidebar,
  isNewNoteMode = false,
  isGuest = false,
  onOpenAuth,
}: NoteEditorProps, ref) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [isArchived, setIsArchived] = useState(false);
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');

  // Form Validation states
  const [titleError, setTitleError] = useState<string | null>(null);
  const [contentError, setContentError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [socialDestinations, setSocialDestinations] = useState<SocialDestination[]>([]);
  const [selectedDestinationIds, setSelectedDestinationIds] = useState<string[]>([]);
  const [socialPickerOpen, setSocialPickerOpen] = useState(false);
  const [socialPickerPosition, setSocialPickerPosition] = useState<{ left: number; top: number } | null>(null);
  const [publishingToSocial, setPublishingToSocial] = useState(false);
  const [socialResults, setSocialResults] = useState<SocialPublishResult[]>([]);
  const [socialError, setSocialError] = useState<string | null>(null);
  const [draftId, setDraftId] = useState<string>();
  const [recoveredBackup, setRecoveredBackup] = useState<LocalDraftBackup | null>(null);

  const titleInputRef = useRef<HTMLInputElement>(null);
  const contentInputRef = useRef<HTMLTextAreaElement>(null);
  const socialTriggerRef = useRef<HTMLButtonElement>(null);
  const socialPickerRef = useRef<HTMLDivElement>(null);
  const loadedNoteIdRef = useRef<string | null>(null);

  const handleContentKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!contentInputRef.current) return;
    if (e.metaKey || e.ctrlKey) {
      if (e.key.toLowerCase() === 'b') {
        e.preventDefault();
        const updated = applyMarkdownAction(contentInputRef.current, 'bold');
        setContent(updated);
      } else if (e.key.toLowerCase() === 'i') {
        e.preventDefault();
        const updated = applyMarkdownAction(contentInputRef.current, 'italic');
        setContent(updated);
      } else if (e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const updated = applyMarkdownAction(contentInputRef.current, 'link');
        setContent(updated);
      }
    }
  };

  useLayoutEffect(() => {
    if (!socialPickerOpen) {
      setSocialPickerPosition(null);
      return;
    }

    const updatePosition = () => {
      const trigger = socialTriggerRef.current;
      const picker = socialPickerRef.current;
      if (!trigger || !picker) return;

      const triggerRect = trigger.getBoundingClientRect();
      const pickerWidth = picker.getBoundingClientRect().width;
      const pickerHeight = picker.getBoundingClientRect().height;
      const margin = 8;
      const left = Math.min(
        Math.max(margin, triggerRect.right - pickerWidth),
        window.innerWidth - pickerWidth - margin,
      );
      const below = triggerRect.bottom + margin;
      const top = below + pickerHeight <= window.innerHeight - margin
        ? below
        : Math.max(margin, triggerRect.top - pickerHeight - margin);

      setSocialPickerPosition({ left, top });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [socialPickerOpen]);

  useEffect(() => {
    if (!socialPickerOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target;
      if (
        target instanceof Node &&
        !socialPickerRef.current?.contains(target) &&
        !socialTriggerRef.current?.contains(target)
      ) {
        setSocialPickerOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setSocialPickerOpen(false);
        socialTriggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [socialPickerOpen]);

  // Sync state when selected note changes
  useEffect(() => {
    if (!note) {
      loadedNoteIdRef.current = null;
      setRecoveredBackup(null);
      return;
    }
    if (loadedNoteIdRef.current === note.id) return;

    loadedNoteIdRef.current = note.id;
    const initialTitle = note.title || '';
    const initialContent = note.content || '';
    const initialTags = Array.isArray(note.tags) ? note.tags : [];

    setTitle(initialTitle);
    setContent(initialContent);
    setTags(initialTags);
    setIsArchived(note.isArchived || false);
    setDraftId(note.id);
    setTitleError(null);
    setContentError(null);
    setSaveSuccess(null);
    setSaveError(null);

    // Check for offline backup newer than remote note
    const backup = getDraftBackup(note.id);
    if (backup && isBackupNewer(backup, note.updatedAt)) {
      if (backup.content !== initialContent || backup.title !== initialTitle) {
        setRecoveredBackup(backup);
      } else {
        setRecoveredBackup(null);
      }
    } else {
      setRecoveredBackup(null);
    }
  }, [note?.id, note?.title, note?.content, note?.tags, note?.isArchived, note?.updatedAt]);

  useEffect(() => {
    if (isNewNoteMode) {
      setTitle('');
      setContent('');
      setTags([]);
      setIsArchived(false);
      setDraftId(undefined);
      setTitleError(null);
      setContentError(null);
      setSaveSuccess(null);
      setSaveError(null);

      const backup = getDraftBackup('new_note');
      if (backup && (backup.title.trim() || backup.content.trim())) {
        setRecoveredBackup(backup);
      } else {
        setRecoveredBackup(null);
      }
    }
  }, [isNewNoteMode]);

  useEffect(() => {
    if (isGuest || !note) {
      setSocialDestinations([]);
      setSelectedDestinationIds([]);
      return;
    }

    let cancelled = false;
    fetch('/api/social/accounts')
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not load connected destinations.');
        if (!cancelled) setSocialDestinations(data.accounts as SocialDestination[]);
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setSocialError(error instanceof Error ? error.message : 'Could not load connected destinations.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isGuest, note?.id]);

  // Focus title input on new note
  useEffect(() => {
    if (isNewNoteMode) {
      titleInputRef.current?.focus();
    }
  }, [isNewNoteMode]);

  // Save Keyboard Shortcut (Cmd+S / Ctrl+S)
  const isZenMode = useAppStore((state) => state.isZenMode);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
      } else if (e.key === 'Escape' && !isZenMode) {
        if (window.innerWidth < 768) {
          e.preventDefault();
          onBackMobile();
        } else if (note?.id) {
          const activeItem = document.getElementById(`note-item-${note.id}`);
          if (activeItem) {
            e.preventDefault();
            activeItem.focus();
          }
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  const handleAddTag = () => {
    const trimmed = tagInput.trim().replace(/^#/, '');
    if (trimmed && !tags.includes(trimmed)) {
      setTags([...tags, trimmed]);
      setTagInput('');
    }
  };

  const handleTagInputKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ',') {
      e.preventDefault();
      handleAddTag();
    }
  };

  const handleRemoveTag = (tagToRemove: string) => {
    setTags(tags.filter((t) => t !== tagToRemove));
  };

  // Memoized character and word count calculations
  const { charCount, wordCount } = useMemo(() => {
    const trimmed = content.trim();
    return {
      charCount: content.length,
      wordCount: trimmed ? trimmed.split(/\s+/).length : 0,
    };
  }, [content]);

  // Dirty tracking: Save is only enabled when content differs from the saved note
  const isDirty = useMemo(() => {
    if (isNewNoteMode) return Boolean(title || content || tags.length);
    if (!note) return false;
    const tagsChanged = JSON.stringify(tags) !== JSON.stringify(Array.isArray(note.tags) ? note.tags : []);
    return title !== (note.title || '') || content !== (note.content || '') || tagsChanged;
  }, [isNewNoteMode, note, title, content, tags]);

  // Auto-backup to localStorage on keystroke (debounced 300ms)
  useEffect(() => {
    if (!isDirty) return;
    const key = note?.id ?? (isNewNoteMode ? 'new_note' : null);
    const timer = setTimeout(() => {
      saveDraftBackup(key, { title, content, tags });
    }, 300);
    return () => clearTimeout(timer);
  }, [title, content, tags, isDirty, note?.id, isNewNoteMode]);

  const handleRestoreBackup = () => {
    if (!recoveredBackup) return;
    setTitle(recoveredBackup.title);
    setContent(recoveredBackup.content);
    setTags(recoveredBackup.tags);
    setRecoveredBackup(null);
    toast.info('Restored unsaved local backup');
  };

  const handleDiscardBackup = () => {
    const key = note?.id ?? (isNewNoteMode ? 'new_note' : null);
    clearDraftBackup(key);
    setRecoveredBackup(null);
    toast.info('Discarded local backup');
  };

  const validateForm = () => {
    let isValid = true;
    if (!title.trim()) {
      setTitleError('Title is required to save note.');
      isValid = false;
    } else {
      setTitleError(null);
    }

    if (!content.trim()) {
      setContentError('Content cannot be blank.');
      isValid = false;
    } else {
      setContentError(null);
    }

    return isValid;
  };

  const saveDraft = async (showSuccess: boolean, openDraft = false): Promise<boolean> => {
    if (isGuest) {
      onOpenAuth?.();
      return false;
    }

    setSaving(true);
    setSaveSuccess(null);
    setSaveError(null);
    try {
      const savedDraft = await onSaveDraft({
        id: note?.id ?? draftId,
        title,
        content,
        tags,
        isArchived: false,
        isDraft: true,
      });
      setDraftId(savedDraft.id);
      clearDraftBackup(note?.id ?? draftId ?? (isNewNoteMode ? 'new_note' : null));
      setRecoveredBackup(null);
      if (openDraft) onDraftSaved(savedDraft);
      if (showSuccess) {
        setSaveSuccess('Draft saved successfully.');
        toast.success('Draft saved successfully.');
      }
      return true;
    } catch {
      setSaveError('Draft could not be saved to cloud. Changes are safely stored in local backup.');
      toast.error('Cloud save failed — changes saved to offline backup');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    if (!validateForm()) {
      if (!isGuest) {
        const saved = await saveDraft(false, true);
        if (saved) {
          setSaveSuccess('Saved as a draft. Complete the required fields before publishing.');
        }
      }
      return;
    }
    setSaving(true);
    setSaveSuccess(null);
    setSaveError(null);

    try {
      await onSaveNote({
        id: note?.id ?? draftId,
        title: title.trim(),
        content: content.trim(),
        tags,
        isArchived,
        isDraft: false,
      });
      clearDraftBackup(note?.id ?? draftId ?? (isNewNoteMode ? 'new_note' : null));
      setRecoveredBackup(null);
      setSaveSuccess('Note published successfully.');
      toast.success('Note published successfully.');
      setTimeout(() => setSaveSuccess(null), 3000);
    } catch {
      setSaveError('Note could not be saved. Your changes are saved in local backup; try again.');
      toast.error('Network drop — note preserved in local backup');
    } finally {
      setSaving(false);
    }
  };

  const handlePublishToSocial = async () => {
    if (!note || isNewNoteMode || isDirty || !title.trim() || !content.trim() || !selectedDestinationIds.length) return;
    setPublishingToSocial(true);
    setSocialResults([]);
    setSocialError(null);
    try {
      const results = await onPublishToSocial(note.id, selectedDestinationIds);
      setSocialResults(results);
    } catch (error) {
      setSocialError(error instanceof Error ? error.message : 'Could not publish to selected social destinations.');
    } finally {
      setPublishingToSocial(false);
    }
  };

  const eligibleDestinations = socialDestinations.filter((destination) => !destination.needsReauthorization);
  const allEligibleSelected = eligibleDestinations.length > 0 &&
    eligibleDestinations.every((destination) => selectedDestinationIds.includes(destination.id));
  const toggleDestination = (id: string) => {
    setSelectedDestinationIds((current) =>
      current.includes(id) ? current.filter((selectedId) => selectedId !== id) : [...current, id]
    );
    setSocialResults([]);
  };
  const toggleAllDestinations = () => {
    setSelectedDestinationIds(allEligibleSelected ? [] : eligibleDestinations.map((destination) => destination.id));
    setSocialResults([]);
  };

  useImperativeHandle(ref, () => ({
    saveDraftIfDirty: () => {
      if (saving) return Promise.resolve(false);
      return isDirty ? saveDraft(false) : Promise.resolve(true);
    },
  }));

  if (!note && !isNewNoteMode) {
    return (
      <div className="hidden md:flex flex-1 flex-col items-center justify-center p-8 text-center bg-(--bg-main) space-y-4" aria-label="No Note Selected">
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
          onClick={() => {
            if (isGuest) {
              onOpenAuth?.();
              return;
            }
            // Trigger new note via focus
            const newBtn = document.querySelector('button[title*="Cmd+N"]') as HTMLButtonElement;
            newBtn?.click();
          }}
          className="px-4 py-2 bg-(--primary) text-(--primary-contrast) text-xs font-bold rounded-xl btn-interactive focus-ring shadow-sm flex items-center space-x-2"
        >
          <Plus className="w-4 h-4" />
          <span>{isGuest ? 'Sign In to Create Note' : 'Create New Note'}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full w-full bg-(--bg-main) overflow-hidden" aria-label="Note Editor View">
      {/* Top Action Bar */}
      <EditorHeader
        note={note}
        mode={mode}
        onSetMode={setMode}
        isGuest={isGuest}
        onOpenAuth={onOpenAuth}
        isNewNoteMode={isNewNoteMode}
        isDirty={isDirty}
        saving={saving}
        title={title}
        content={content}
        onSaveDraft={() => void saveDraft(true, true)}
        onSaveNote={handleSave}
        socialDestinations={socialDestinations}
        selectedDestinationIds={selectedDestinationIds}
        socialPickerOpen={socialPickerOpen}
        socialPickerPosition={socialPickerPosition}
        publishingToSocial={publishingToSocial}
        socialTriggerRef={socialTriggerRef}
        socialPickerRef={socialPickerRef}
        onToggleSocialPicker={() => setSocialPickerOpen((open) => !open)}
        onToggleDestination={toggleDestination}
        onToggleAllDestinations={toggleAllDestinations}
        allEligibleSelected={allEligibleSelected}
        onPublishToSocial={() => void handlePublishToSocial()}
      />

      {/* Offline Draft Recovery Banner */}
      {recoveredBackup && (
        <div
          role="alert"
          className="motion-fade-in mx-6 mt-4 p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl text-amber-200 text-xs flex flex-wrap items-center justify-between gap-2 shadow-sm"
        >
          <div className="flex items-center space-x-2 min-w-0">
            <RotateCcw className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              Unsaved offline changes found from{' '}
              <strong className="text-amber-300 font-semibold">
                {new Date(recoveredBackup.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </strong>
              .
            </span>
          </div>
          <div className="flex items-center space-x-2 shrink-0">
            <button
              type="button"
              onClick={handleRestoreBackup}
              className="px-2.5 py-1 bg-amber-500 text-slate-950 font-bold rounded-lg hover:bg-amber-400 transition-colors cursor-pointer text-[11px]"
            >
              Restore
            </button>
            <button
              type="button"
              onClick={handleDiscardBackup}
              className="px-2 py-1 text-amber-300/70 hover:text-amber-200 transition-colors cursor-pointer text-[11px]"
            >
              Discard
            </button>
          </div>
        </div>
      )}

      {/* Validation Toast Feedback */}
      {saveSuccess && (
        <div className="motion-fade-in mx-6 mt-4 p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-xl text-emerald-400 text-xs font-semibold flex items-center space-x-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{saveSuccess}</span>
        </div>
      )}
      {saveError && (
        <div role="alert" className="mx-6 mt-4 p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-red-400 text-xs font-semibold">
          {saveError}
        </div>
      )}
      {socialResults.length > 0 && (
        <div className="mx-6 mt-4 p-3 bg-(--bg-surface) border border-(--border-color) rounded-xl space-y-1 text-xs" role="status">
          {socialResults.map((result) => (
            <p key={result.accountId} className={result.status === 'PUBLISHED' ? 'text-emerald-400' : 'text-amber-400'}>
              <strong>{result.displayName}:</strong> {result.message}
            </p>
          ))}
        </div>
      )}
      {socialError && (
        <div className="mx-6 mt-4 p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-red-400 text-xs font-semibold" role="alert">
          {socialError}
        </div>
      )}

      {/* Mobile Back Navigation Sub-Bar */}
      <div className="px-4 py-2 bg-(--bg-card) border-b border-(--border-color) flex items-center justify-between md:hidden shrink-0">
        <button
          onClick={onBackMobile}
          className="flex items-center space-x-2 text-xs font-bold text-(--primary) hover:underline btn-interactive focus-ring"
          aria-label="Back to note list"
        >
          <ArrowLeft className="w-5 h-5" />
          <span>Notes</span>
        </button>
      </div>

      {/* Main Scrollable Editor Area */}
      <div className="flex-1 overflow-y-auto p-6 space-y-6 max-w-4xl w-full mx-auto">
        {/* Title Input */}
        <div className="space-y-1">
          <label htmlFor="note-title-input" className="sr-only">
            Note Title
          </label>
          <input
            ref={titleInputRef}
            id="note-title-input"
            type="text"
            placeholder="Note Title..."
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              if (titleError) setTitleError(null);
            }}
            aria-invalid={titleError ? 'true' : 'false'}
            aria-describedby={titleError ? 'title-error-msg' : undefined}
            className={`w-full text-2xl sm:text-3xl font-extrabold bg-transparent border-b pb-2 text-(--text-main) placeholder-(--text-muted)/50 focus-ring transition-colors ${
              titleError ? 'border-red-500 text-red-400' : 'border-(--border-color)'
            }`}
          />
          {titleError && (
            <p id="title-error-msg" className="text-xs font-medium text-red-500 flex items-center space-x-1 pt-1">
              <AlertCircle className="w-3.5 h-3.5" />
              <span>{titleError}</span>
            </p>
          )}
        </div>

        {/* Tag Editor Section */}
        <TagManager
          tags={tags}
          tagInput={tagInput}
          onTagInputChange={setTagInput}
          onAddTag={handleAddTag}
          onRemoveTag={handleRemoveTag}
          onKeyDown={handleTagInputKeyDown}
        />

        {/* Content Section (Edit vs Preview) */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-(--text-muted) pb-1">
            <span className="font-semibold uppercase tracking-wider">Content</span>
            <div className="flex items-center space-x-3">
              <span>{wordCount} words</span>
              <span>•</span>
              <span>{charCount} characters</span>
            </div>
          </div>

          {mode === 'edit' ? (
            <div className={`border rounded-2xl overflow-hidden transition-colors bg-(--bg-surface) ${
              contentError ? 'border-red-500 ring-1 ring-red-500/30' : 'border-(--border-color) focus-within:border-(--primary)'
            }`}>
              <MarkdownToolbar
                textareaRef={contentInputRef}
                onContentChange={(newText) => {
                  setContent(newText);
                  if (contentError) setContentError(null);
                }}
              />
              <textarea
                ref={contentInputRef}
                id="note-content-input"
                placeholder="Type your notes here... Line breaks and Markdown text are preserved."
                value={content}
                onChange={(e) => {
                  setContent(e.target.value);
                  if (contentError) setContentError(null);
                }}
                onKeyDown={handleContentKeyDown}
                aria-invalid={contentError ? 'true' : 'false'}
                aria-describedby={contentError ? 'content-error-msg' : undefined}
                className="w-full min-h-64 md:min-h-96 p-4 bg-transparent border-0 text-sm leading-relaxed text-(--text-main) placeholder-(--text-muted)/50 focus:outline-none resize-y"
                style={{ fontFamily: 'var(--font-family-active)' }}
              />
              {contentError && (
                <p id="content-error-msg" className="text-xs font-medium text-red-500 flex items-center space-x-1 p-3 pt-0">
                  <AlertCircle className="w-3.5 h-3.5" />
                  <span>{contentError}</span>
                </p>
              )}
            </div>
          ) : (
            <MarkdownPreview content={content} />
          )}
        </div>


      </div>
    </div>
  );
});
