'use client';

import React, { forwardRef, useState, useEffect, useLayoutEffect, useRef, useMemo, useImperativeHandle } from 'react';
import {
  Save,
  Tag as TagIcon,
  X,
  Plus,
  AlertCircle,
  CheckCircle2,
  Calendar,
  Eye,
  Edit3,
  ArrowLeft,
  Menu,
  Lock,
  Share2,
} from 'lucide-react';
import { NoteItem } from './NoteList';

interface SocialDestination {
  id: string;
  provider: string;
  accountType: string;
  displayName: string;
  needsReauthorization: boolean;
}

interface SocialPublishResult {
  accountId: string;
  provider: string;
  displayName: string;
  status: string;
  message: string;
}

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

  const titleInputRef = useRef<HTMLInputElement>(null);
  const socialTriggerRef = useRef<HTMLButtonElement>(null);
  const socialPickerRef = useRef<HTMLDivElement>(null);
  const loadedNoteIdRef = useRef<string | null>(null);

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
      return;
    }
    if (loadedNoteIdRef.current === note.id) return;

    loadedNoteIdRef.current = note.id;
    setTitle(note.title || '');
    setContent(note.content || '');
    setTags(Array.isArray(note.tags) ? note.tags : []);
    setIsArchived(note.isArchived || false);
    setDraftId(note.id);
    setTitleError(null);
    setContentError(null);
    setSaveSuccess(null);
    setSaveError(null);
  }, [note?.id]);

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
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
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
      if (openDraft) onDraftSaved(savedDraft);
      if (showSuccess) setSaveSuccess('Draft saved successfully.');
      return true;
    } catch {
      setSaveError('Draft could not be saved. Your changes are still here; try again.');
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async () => {
    if (isGuest) {
      onOpenAuth?.();
      return;
    }
    if (!validateForm()) {
      const saved = await saveDraft(false, true);
      if (saved) {
        setSaveSuccess('Saved as a draft. Complete the required fields before publishing.');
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
      setSaveSuccess('Note published successfully.');
      setTimeout(() => setSaveSuccess(null), 3000);
    } catch {
      setSaveError('Note could not be saved. Your changes are still here; try again.');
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
      <div className="px-3 py-2.5 bg-(--bg-surface) border-b border-(--border-color) flex items-center justify-between gap-2 shrink-0">
        {/* Left: Hamburger (mobile/tablet) + Mode Switcher */}
        <div className="flex items-center space-x-2">
          {/* Hamburger Menu — opens sidebar on mobile/tablet */}
          {/* {onOpenMobileSidebar && (
            <button
              onClick={onOpenMobileSidebar}
              className="p-1.5 rounded-lg text-(--text-main) bg-(--bg-card) border border-(--border-color) hover:bg-(--bg-surface-hover) lg:hidden btn-interactive focus-ring shadow-xs flex items-center justify-center shrink-0"
              aria-label="Open sidebar drawer"
              title="Open navigation menu"
            >
              <Menu className="w-5 h-5 text-(--primary)" />
            </button>
          )} */}

          {/* Edit / Preview Mode Switcher */}
          <div className="flex items-center p-1 bg-(--bg-card) border border-(--border-color) rounded-xl">
            <button
              onClick={() => {
                if (isGuest) {
                  onOpenAuth?.();
                  return;
                }
                setMode('edit');
              }}
              className={`px-2.5 py-1 text-xs font-semibold rounded-lg flex items-center space-x-1 btn-interactive focus-ring ${
                mode === 'edit' && !isGuest
                  ? 'bg-(--primary) text-(--primary-contrast) shadow-xs'
                  : isGuest
                  ? 'text-(--text-muted) hover:text-(--primary) cursor-pointer'
                  : 'text-(--text-muted) hover:text-(--text-main)'
              }`}
              aria-label={isGuest ? 'Sign in to edit notes' : 'Edit note'}
              title={isGuest ? 'Sign in to edit notes' : 'Switch to edit mode'}
            >
              {isGuest ? <Lock className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
              <span className="text-[10px] sm:text-xs">{isGuest ? 'Sign In' : 'Edit'}</span>
            </button>
            <button
              onClick={() => setMode('preview')}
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

        {/* Right: Save Note only — Archive & Delete moved to note cards in NoteList */}
        <div className="flex items-center gap-2">
          <div className="relative">
            <button
              ref={socialTriggerRef}
              type="button"
              onClick={() => setSocialPickerOpen((open) => !open)}
              disabled={!note || isNewNoteMode || saving || publishingToSocial}
              className="flex p-1.5 sm:px-3 sm:py-1.5 text-xs font-bold rounded-xl btn-interactive focus-ring border border-(--border-color) bg-(--bg-card) text-(--text-main) hover:border-(--primary) items-center space-x-1.5 disabled:opacity-50"
              aria-expanded={socialPickerOpen}
              aria-haspopup="dialog"
              aria-controls="social-destination-picker"
            >
              <Share2 className="w-4 h-4" />
              <span>{publishingToSocial ? 'Publishing…' : 'Social publish'}</span>
            </button>
            {socialPickerOpen && (
              <div
                ref={socialPickerRef}
                id="social-destination-picker"
                className="fixed z-60 max-h-[70vh] overflow-y-auto p-3 space-y-3 rounded-xl border border-(--border-color) bg-(--bg-surface) shadow-2xl"
                style={{
                  width: 'min(20rem, calc(100vw - 1rem))',
                  left: socialPickerPosition?.left ?? 8,
                  top: socialPickerPosition?.top ?? 8,
                  visibility: socialPickerPosition ? 'visible' : 'hidden',
                }}
                role="dialog"
                aria-label="Choose social destinations"
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs font-bold text-(--text-main)">Publish destinations</span>
                  <button
                    type="button"
                    onClick={toggleAllDestinations}
                    disabled={!eligibleDestinations.length}
                    className="text-xs font-semibold text-(--primary) disabled:opacity-50"
                  >
                    {allEligibleSelected ? 'Clear all' : 'Select all'}
                  </button>
                </div>
                {socialDestinations.length ? (
                  <div className="space-y-2">
                    {socialDestinations.map((destination) => (
                      <label key={destination.id} className="flex items-start gap-2 text-xs">
                        <input
                          type="checkbox"
                          checked={selectedDestinationIds.includes(destination.id)}
                          disabled={destination.needsReauthorization}
                          onChange={() => toggleDestination(destination.id)}
                          className="mt-0.5 accent-(--primary)"
                        />
                        <span className="min-w-0">
                          <span className="block font-semibold text-(--text-main)">
                            {destination.displayName}
                          </span>
                          <span className="text-(--text-muted)">
                            {destination.provider} · {destination.accountType.toLowerCase()}
                            {destination.needsReauthorization ? ' · reconnect in Settings' : ''}
                          </span>
                        </span>
                      </label>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-(--text-muted)">
                    No connected destinations yet. Connect accounts in Settings.
                  </p>
                )}
                {isDirty && (
                  <p className="text-xs text-amber-400">Save your edits before publishing the note.</p>
                )}
                <button
                  type="button"
                  onClick={() => void handlePublishToSocial()}
                  disabled={
                    !selectedDestinationIds.length ||
                    !eligibleDestinations.some((destination) => selectedDestinationIds.includes(destination.id)) ||
                    isDirty ||
                    !title.trim() ||
                    !content.trim() ||
                    publishingToSocial
                  }
                  className="w-full px-3 py-2 rounded-lg text-xs font-bold bg-(--primary) text-(--primary-contrast) disabled:opacity-50"
                >
                  {publishingToSocial ? 'Publishing…' : `Publish to ${selectedDestinationIds.length || ''} selected`}
                </button>
              </div>
            )}
          </div>
          <button
            onClick={() => void saveDraft(true, true)}
            disabled={saving || (!isDirty && !isNewNoteMode && (!note || note.isDraft))}
            className="flex px-2 py-1.5 sm:px-3 text-xs font-bold rounded-xl btn-interactive focus-ring border border-(--border-color) bg-(--bg-card) text-(--text-main) hover:border-(--primary) items-center space-x-1 disabled:opacity-50"
            aria-label={saving ? 'Saving draft...' : 'Save as Draft'}
          >
            <Save className="w-4 h-4" />
            <span className="text-[10px] sm:text-xs">{saving ? 'Saving…' : 'Draft'}</span>
          </button>
          <button
            onClick={handleSave}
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
        <div className="space-y-2">
          <div className="flex items-center space-x-2 text-xs font-bold text-(--text-muted) uppercase tracking-wider">
            <TagIcon className="w-3.5 h-3.5 text-(--primary)" />
            <span>Tags</span>
          </div>

          <div className="flex flex-wrap items-center gap-2 p-2 bg-(--bg-surface) border border-(--border-color) rounded-xl min-h-11">
            {tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-(--primary)/15 border border-(--primary)/30 text-xs font-bold text-(--primary)"
              >
                <span>#{tag}</span>
                <button
                  onClick={() => handleRemoveTag(tag)}
                  className="hover:text-red-400 btn-interactive focus-ring rounded"
                  aria-label={`Remove tag ${tag}`}
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}

            <div className="flex items-center space-x-1 flex-1 min-w-35">
              <input
                type="text"
                placeholder="Add tag (Press Enter)..."
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={handleTagInputKeyDown}
                className="w-full text-xs bg-transparent text-(--text-main) placeholder-(--text-muted) focus:outline-none px-2 py-1"
              />
              {tagInput.trim() && (
                <button
                  onClick={handleAddTag}
                  className="p-1 text-(--primary) hover:bg-(--primary)/10 rounded btn-interactive focus-ring"
                  title="Add tag"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        </div>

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
            <div>
              <textarea
                id="note-content-input"
                placeholder="Type your notes here... Line breaks and Markdown text are preserved."
                value={content}
                onChange={(e) => {
                  setContent(e.target.value);
                  if (contentError) setContentError(null);
                }}
                aria-invalid={contentError ? 'true' : 'false'}
                aria-describedby={contentError ? 'content-error-msg' : undefined}
                className={`w-full min-h-64 md:min-h-96 p-4 bg-(--bg-surface) border rounded-2xl text-sm leading-relaxed text-(--text-main) placeholder-(--text-muted)/50 focus-ring resize-y ${
                  contentError ? 'border-red-500' : 'border-(--border-color)'
                }`}
                style={{ fontFamily: 'var(--font-family-active)' }}
              />
              {contentError && (
                <p id="content-error-msg" className="text-xs font-medium text-red-500 flex items-center space-x-1 pt-1">
                  <AlertCircle className="w-3.5 h-3.5" />
                  <span>{contentError}</span>
                </p>
              )}
            </div>
          ) : (
            <div
              className="w-full min-h-90 p-6 bg-(--bg-surface) border border-(--border-color) rounded-2xl text-sm leading-relaxed text-(--text-main) whitespace-pre-wrap"
              style={{ fontFamily: 'var(--font-family-active)' }}
            >
              {content || <span className="text-(--text-muted) italic">No content written yet.</span>}
            </div>
          )}
        </div>


      </div>
    </div>
  );
});
