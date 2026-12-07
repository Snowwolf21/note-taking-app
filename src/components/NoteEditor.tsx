'use client';

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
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
  type SocialPublishResult,
} from './editor';
import { useNoteAutosave, type NoteSnapshot } from './editor/useNoteAutosave';
import { useSocialPublishing } from './editor/useSocialPublishing';
import { calculateReadingMetrics } from '@/lib/markdown-tools';
import { markdownToPlainText } from '@/lib/markdown-plain-text';
import { useAppStore } from '@/store/useAppStore';

export type { NoteSnapshot };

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

export const NoteEditor = forwardRef<NoteEditorHandle, NoteEditorProps>(function NoteEditor({
  note, ownerKey, isGuest, onSave, onCreated, onMoveToNotes, onPublishToSocial, onBack, onOpenAuth,
}, ref) {
  const {
    snapshot, snapshotRef, noteId, noteIdRef, status, saveError, autosaver, updateNote,
    recoveredBackup, restoreBackup, discardBackup,
  } = useNoteAutosave({ note, ownerKey, onSave, onCreated });
  const { title, content, tags } = snapshot;
  const social = useSocialPublishing({ isGuest, noteId, title, content, flush: () => autosaver.flush(), publish: onPublishToSocial });
  const [tagInput, setTagInput] = useState('');
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [editor, setEditor] = useState<Editor | null>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useImperativeHandle(ref, () => ({
    flush: () => autosaver.flush(),
    getSnapshot: () => snapshotRef.current,
  }), [autosaver, snapshotRef]);

  useEffect(() => {
    if (!note) titleInputRef.current?.focus();
    // Only when the editor opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cmd/Ctrl+S saves now; Escape goes back to the list (on phones) or to this note in it.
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
          onBackRef.current();
        } else {
          document.getElementById(`note-item-${noteIdRef.current}`)?.focus();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [autosaver, isZenMode, noteIdRef]);

  const handleAddTag = () => {
    const tag = tagInput.trim().replace(/^#/, '');
    setTagInput('');
    if (tag && !tags.includes(tag)) updateNote({ tags: [...tags, tag] });
  };

  const { words } = calculateReadingMetrics(markdownToPlainText(content));

  return (
    <div className="flex-1 flex flex-col h-full w-full bg-(--bg-main) overflow-hidden" aria-label="Note Editor View">
      <EditorHeader
        mode={mode}
        onSetMode={setMode}
        onBack={onBack}
        canPublish={Boolean(noteId)}
        onRequestPublish={isGuest ? onOpenAuth : social.togglePicker}
        title={title}
        content={content}
        socialDestinations={social.destinations}
        selectedDestinationIds={social.selectedIds}
        socialPickerOpen={social.pickerOpen}
        socialPickerPosition={social.pickerPosition}
        publishingToSocial={social.publishing}
        socialTriggerRef={social.triggerRef}
        socialPickerRef={social.pickerRef}
        onToggleDestination={social.toggleDestination}
        onToggleAllDestinations={social.toggleAll}
        allEligibleSelected={social.allEligibleSelected}
        onPublishToSocial={social.publish}
      />

      {recoveredBackup && <DraftRecoveryBanner backup={recoveredBackup} onRestore={restoreBackup} onDiscard={discardBackup} />}
      <SocialFeedbackBanner results={social.results} error={social.error} />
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
