'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { NoteItem } from '@/components/NoteList';
import type { SaveNotePayload } from '@/hooks/useNotes';
import { createAutosaver, type Autosaver, type SaveStatus } from '@/lib/autosave';
import { clearDraftBackup, getDraftBackup, isBackupNewer, saveDraftBackup, type LocalDraftBackup } from '@/lib/draft-storage';
import { toast } from '@/store/useToastStore';

export interface NoteSnapshot {
  title: string;
  content: string;
  tags: string[];
}

interface Options {
  /** Null for a new note. The note is only read on mount. */
  note: NoteItem | null;
  /** Separates unsaved new-note backups of different people using the same browser. */
  ownerKey: string;
  onSave: (payload: SaveNotePayload) => Promise<NoteItem>;
  onCreated: (id: string) => void;
}

const isBlank = ({ title, content, tags }: NoteSnapshot) => !title.trim() && !content.trim() && !tags.length;

/** A local backup newer than the saved note, and different from it, is offered back to the user. */
function findNewerBackup(note: NoteItem | null, newNoteBackupKey: string): LocalDraftBackup | null {
  const backup = getDraftBackup(note?.id ?? newNoteBackupKey);
  if (!backup || !note) return backup;
  const differs = backup.content !== note.content || backup.title !== note.title ||
    JSON.stringify(backup.tags) !== JSON.stringify(note.tags);
  return differs && isBackupNewer(backup, note.updatedAt) ? backup : null;
}

/**
 * The note being edited, saved as you type. Every change is backed up in the browser first, then saved after
 * a pause, and saved at once when the page is hidden, closed, comes back online or the editor unmounts.
 */
export function useNoteAutosave({ note, ownerKey, onSave, onCreated }: Options) {
  const newNoteBackupKey = `new_note_${ownerKey}`;
  const [snapshot, setSnapshot] = useState<NoteSnapshot>(() => ({
    title: note?.title ?? '',
    content: note?.content ?? '',
    tags: note?.tags ?? [],
  }));
  const [noteId, setNoteId] = useState(note?.id ?? null);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [recoveredBackup, setRecoveredBackup] = useState(() => findNewerBackup(note, newNoteBackupKey));

  const snapshotRef = useRef(snapshot);
  const noteIdRef = useRef(noteId);
  const mountedRef = useRef(true);
  const callbacksRef = useRef({ onSave, onCreated });
  callbacksRef.current = { onSave, onCreated };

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

  const restoreBackup = () => {
    if (!recoveredBackup) return;
    updateNote({ title: recoveredBackup.title, content: recoveredBackup.content, tags: recoveredBackup.tags });
    setRecoveredBackup(null);
  };
  const discardBackup = () => {
    clearDraftBackup(noteIdRef.current ?? newNoteBackupKey);
    setRecoveredBackup(null);
  };

  return {
    snapshot, snapshotRef, noteId, noteIdRef, status, saveError, autosaver, updateNote,
    recoveredBackup, restoreBackup, discardBackup,
  };
}
