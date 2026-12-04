'use client';

import React, { forwardRef, useCallback, useState, useEffect, useLayoutEffect, useRef, useImperativeHandle } from 'react';
import type { Editor } from '@tiptap/react';

import type { NoteItem } from './NoteList';
import type { SaveNotePayload } from '@/hooks/useNotes';
import { Button } from './ui/Button';
import { MarkdownPreview } from './MarkdownPreview';
import {
  EditorHeader,
  TagManager,
  MarkdownToolbar,
  RichTextEditor,
  SaveStatus,
  DraftRecoveryBanner,
  SocialFeedbackBanner,
  type SocialDestination,
  type SocialPublishResult,
} from './editor';
import { createAutosaver, type Autosaver, type SaveStatus as Status } from '@/lib/autosave';
import { calculateReadingMetrics } from '@/lib/markdown-tools';
import { markdownToPlainText } from '@/lib/markdown-plain-text';
import {
  saveDraftBackup,
  getDraftBackup,
  clearDraftBackup,
  isBackupNewer,
  type LocalDraftBackup,
} from '@/lib/draft-storage';
import { toast } from '@/store/useToastStore';
import { useAppStore } from '@/store/useAppStore';

export interface NoteSnapshot {
  title: string;
  content: string;
  tags: string[];
}

interface NoteEditorProps {
  /** Null for a new note. Mount with a key per note: the note is only read on mount. */
  note: NoteItem | null;
  /** Separates unsaved new-note backups of different people using the same browser. */
  ownerKey: string;
  isGuest: boolean;
  onSave: (payload: SaveNotePayload) => Promise<NoteItem>;
  onCreated: (id: string) => void;
  onMoveToNotes: (id: string) => Promise<void>;
  onPublishToSocial: (noteId: string, accountIds: string[]) => Promise<SocialPublishResult[]>;
  onBack: () => void;
  onOpenAuth: () => void;
}

export interface NoteEditorHandle {
  flush: () => Promise<boolean>;
  getSnapshot: () => NoteSnapshot;
}

const isBlank = ({ title, content, tags }: NoteSnapshot) => !title.trim() && !content.trim() && !tags.length;

export const NoteEditor = forwardRef<NoteEditorHandle, NoteEditorProps>(function NoteEditor({
  note,
  ownerKey,
  isGuest,
  onSave,
  onCreated,
  onMoveToNotes,
  onPublishToSocial,
  onBack,
  onOpenAuth,
}, ref) {
  const newNoteBackupKey = `new_note_${ownerKey}`;
  const [snapshot, setSnapshot] = useState<NoteSnapshot>(() => ({
    title: note?.title ?? '',
    content: note?.content ?? '',
    tags: note?.tags ?? [],
  }));
  const { title, content, tags } = snapshot;
  const [noteId, setNoteId] = useState(note?.id ?? null);
  const [tagInput, setTagInput] = useState('');
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [status, setStatus] = useState<Status>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [recoveredBackup, setRecoveredBackup] = useState<LocalDraftBackup | null>(() => {
    const backup = getDraftBackup(note?.id ?? newNoteBackupKey);
    if (!backup) return null;
    if (!note) return backup;
    const differs = backup.content !== note.content || backup.title !== note.title ||
      JSON.stringify(backup.tags) !== JSON.stringify(note.tags);
    return differs && isBackupNewer(backup, note.updatedAt) ? backup : null;
  });

  const [socialDestinations, setSocialDestinations] = useState<SocialDestination[]>([]);
  const [selectedDestinationIds, setSelectedDestinationIds] = useState<string[]>([]);
  const [socialPickerOpen, setSocialPickerOpen] = useState(false);
  const [socialPickerPosition, setSocialPickerPosition] = useState<{ left: number; top: number } | null>(null);
  const [publishingToSocial, setPublishingToSocial] = useState(false);
  const [socialResults, setSocialResults] = useState<SocialPublishResult[]>([]);
  const [socialError, setSocialError] = useState<string | null>(null);

  const titleInputRef = useRef<HTMLInputElement>(null);
  const socialTriggerRef = useRef<HTMLButtonElement>(null);
  const socialPickerRef = useRef<HTMLDivElement>(null);
  const snapshotRef = useRef(snapshot);
  const noteIdRef = useRef(noteId);
  const mountedRef = useRef(true);
  const callbacksRef = useRef({ onSave, onCreated, onBack });
  callbacksRef.current = { onSave, onCreated, onBack };

  // ── Autosave ──────────────────────────────────────────────────────────────
  const autosaverRef = useRef<Autosaver<NoteSnapshot> | null>(null);
  autosaverRef.current ??= createAutosaver<NoteSnapshot>({
    save: async (value) => {
      // Clearing a note that was never saved leaves nothing to create.
      if (!noteIdRef.current && isBlank(value)) return;
      const backupKey = noteIdRef.current ?? newNoteBackupKey;
      const saved = await callbacksRef.current.onSave({ id: noteIdRef.current ?? undefined, ...value });
      if (!autosaverRef.current?.hasPending() || !noteIdRef.current) clearDraftBackup(backupKey);
      if (noteIdRef.current) return;
      noteIdRef.current = saved.id;
      if (autosaverRef.current?.hasPending()) saveDraftBackup(saved.id, snapshotRef.current);
      if (mountedRef.current) {
        setNoteId(saved.id);
        callbacksRef.current.onCreated(saved.id);
      }
    },
    onStatus: (next, error) => {
      if (mountedRef.current) {
        setStatus(next);
        setSaveError(next === 'error' && error instanceof Error ? error.message : null);
      } else if (next === 'error') {
        toast.error('A note could not be saved. Reopen it to restore your changes.', 8000);
      }
    },
  });
  const autosaver = autosaverRef.current;

  const updateNote = useCallback((change: Partial<NoteSnapshot>) => {
    const next = { ...snapshotRef.current, ...change };
    snapshotRef.current = next;
    setSnapshot(next);
    saveDraftBackup(noteIdRef.current ?? newNoteBackupKey, next);
    autosaver.schedule(next);
  }, [autosaver, newNoteBackupKey]);

  useEffect(() => {
    mountedRef.current = true;
    const saveNow = () => { void autosaver.flush(); };
    const handleVisibility = () => { if (document.visibilityState === 'hidden') saveNow(); };
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!autosaver.hasPending()) return;
      saveNow();
      event.preventDefault();
    };
    window.addEventListener('online', saveNow);
    window.addEventListener('beforeunload', handleBeforeUnload);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      mountedRef.current = false;
      window.removeEventListener('online', saveNow);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      document.removeEventListener('visibilitychange', handleVisibility);
      saveNow();
    };
  }, [autosaver]);

  useImperativeHandle(ref, () => ({
    flush: () => autosaver.flush(),
    getSnapshot: () => snapshotRef.current,
  }), [autosaver]);

  useEffect(() => {
    if (!note) titleInputRef.current?.focus();
    // Only when the editor opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const isZenMode = useAppStore((state) => state.isZenMode);
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void autosaver.flush();
      } else if (event.key === 'Escape' && !isZenMode) {
        if (window.innerWidth < 768) {
          event.preventDefault();
          callbacksRef.current.onBack();
        } else {
          document.getElementById(`note-item-${noteIdRef.current}`)?.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [autosaver, isZenMode]);

  // ── Social publishing ─────────────────────────────────────────────────────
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

  useEffect(() => {
    if (isGuest || !noteId) {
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
  }, [isGuest, noteId]);

  const handlePublishToSocial = async () => {
    if (!noteId || !title.trim() || !content.trim() || !selectedDestinationIds.length) return;
    setPublishingToSocial(true);
    setSocialResults([]);
    setSocialError(null);
    try {
      // The server posts its stored copy, so it has to be current.
      if (!(await autosaver.flush())) throw new Error('Your latest changes are not saved yet, so nothing was published.');
      setSocialResults(await onPublishToSocial(noteId, selectedDestinationIds));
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

  const handleAddTag = () => {
    const tag = tagInput.trim().replace(/^#/, '');
    setTagInput('');
    if (tag && !tags.includes(tag)) updateNote({ tags: [...tags, tag] });
  };

  const handleRestoreBackup = () => {
    if (!recoveredBackup) return;
    updateNote({ title: recoveredBackup.title, content: recoveredBackup.content, tags: recoveredBackup.tags });
    setRecoveredBackup(null);
  };

  const handleDiscardBackup = () => {
    clearDraftBackup(noteIdRef.current ?? newNoteBackupKey);
    setRecoveredBackup(null);
  };

  const { words } = calculateReadingMetrics(markdownToPlainText(content));

  return (
    <div className="flex-1 flex flex-col h-full w-full bg-(--bg-main) overflow-hidden" aria-label="Note Editor View">
      <EditorHeader
        mode={mode}
        onSetMode={setMode}
        onBack={onBack}
        canPublish={Boolean(noteId)}
        onRequestPublish={isGuest ? onOpenAuth : () => setSocialPickerOpen((open) => !open)}
        title={title}
        content={content}
        socialDestinations={socialDestinations}
        selectedDestinationIds={selectedDestinationIds}
        socialPickerOpen={socialPickerOpen}
        socialPickerPosition={socialPickerPosition}
        publishingToSocial={publishingToSocial}
        socialTriggerRef={socialTriggerRef}
        socialPickerRef={socialPickerRef}
        onToggleDestination={toggleDestination}
        onToggleAllDestinations={toggleAllDestinations}
        allEligibleSelected={allEligibleSelected}
        onPublishToSocial={() => void handlePublishToSocial()}
      />

      {recoveredBackup && (
        <DraftRecoveryBanner backup={recoveredBackup} onRestore={handleRestoreBackup} onDiscard={handleDiscardBackup} />
      )}
      <SocialFeedbackBanner results={socialResults} error={socialError} />
      {note?.isDraft && (
        <div className="mx-4 mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-(--border-color) bg-(--bg-surface) px-4 py-2 text-sm text-(--text-muted)">
          <span>This note is in Drafts.</span>
          <Button variant="link" onClick={() => void onMoveToNotes(note.id)}>Move to notes</Button>
        </div>
      )}

      <div className="flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[72ch] px-5 pb-24 pt-6 md:pt-10">
          <input
            ref={titleInputRef}
            type="text"
            aria-label="Note title"
            placeholder="Untitled"
            maxLength={200}
            value={title}
            onChange={(event) => updateNote({ title: event.target.value })}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
              event.preventDefault();
              editor?.commands.focus('start');
            }}
            className="min-h-11 w-full bg-transparent text-3xl font-bold tracking-tight text-(--text-main) placeholder-(--text-muted) outline-none"
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4">
            <TagManager
              tags={tags}
              tagInput={tagInput}
              onTagInputChange={setTagInput}
              onAddTag={handleAddTag}
              onRemoveTag={(tag) => updateNote({ tags: tags.filter((candidate) => candidate !== tag) })}
            />
            <div className="flex items-center gap-3 text-xs text-(--text-muted)">
              <SaveStatus status={status} error={saveError} onRetry={() => void autosaver.flush()} />
              <span>{words} {words === 1 ? 'word' : 'words'}</span>
            </div>
          </div>

          {mode === 'edit' ? (
            <>
              <div className="sticky top-0 z-10 mb-5 mt-2 bg-(--bg-main)">
                <MarkdownToolbar editor={editor} />
              </div>
              <RichTextEditor value={content} onChange={(next) => updateNote({ content: next })} onEditorChange={setEditor} />
            </>
          ) : (
            <MarkdownPreview content={content} className="mt-6" />
          )}
        </div>
      </div>
    </div>
  );
});
