'use client';

import { useCallback, useRef, useState } from 'react';
import { useAppStore, type AuthUser } from '@/store/useAppStore';
import type { NoteItem } from '@/components/NoteList';
import type { NoteEditorHandle } from '@/components/NoteEditor';
import type { SaveNotePayload } from '@/hooks/useNotes';
import { saveGuestSavedNote, deleteGuestSavedNote } from '@/lib/guest-notes';
import { clearAllDraftBackups, clearDraftBackup } from '@/lib/draft-storage';
import { toast } from '@/store/useToastStore';

const GUEST_PROMPT_KEY = 'inkwell_guest_prompted';

interface UseNoteActionsOptions {
  user: AuthUser | null;
  selectedNote: NoteItem | null;
  editorRef: React.RefObject<NoteEditorHandle | null>;
  saveNote: (payload: SaveNotePayload) => Promise<NoteItem>;
  archiveToggle: (input: { id: string; isArchived: boolean }) => Promise<void>;
  deleteNote: (input: { id: string; permanent?: boolean }) => Promise<void>;
  restoreNote: (id: string) => Promise<NoteItem>;
  clearCachedNotes: () => void;
  onNoteDeleted: (id: string) => void;
  onNoteRestored: (note: NoteItem) => void;
  onExitWorkspace: () => void;
  broadcastExpired: () => void;
}

/** Keeps a local copy of what a guest wrote so that it can be imported when they sign up. */
function rememberGuestNote(note: NoteItem) {
  try {
    saveGuestSavedNote(note);
  } catch (error) {
    console.warn('Could not keep a local copy of the guest note:', error);
  }
}

export function useNoteActions({
  user,
  selectedNote,
  editorRef,
  saveNote,
  archiveToggle,
  deleteNote,
  restoreNote,
  clearCachedNotes,
  onNoteDeleted,
  onNoteRestored,
  onExitWorkspace,
  broadcastExpired,
}: UseNoteActionsOptions) {
  const openAuthModal = useAppStore((state) => state.openAuthModal);
  const noteToDeleteId = useAppStore((state) => state.noteToDeleteId);
  const setNoteToDeleteId = useAppStore((state) => state.setNoteToDeleteId);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  const handleSaveNote = useCallback(async (payload: SaveNotePayload) => {
    const saved = await saveNote(payload);
    if (!user) {
      rememberGuestNote(saved);
      if (!sessionStorage.getItem(GUEST_PROMPT_KEY)) {
        sessionStorage.setItem(GUEST_PROMPT_KEY, '1');
        toast.info('Saved for this browser. Sign up to keep it everywhere.', 8000, {
          label: 'Sign up',
          onClick: () => openAuthModal('register'),
        });
      }
    }
    return saved;
  }, [openAuthModal, saveNote, user]);

  const handleArchiveToggle = useCallback(async (id: string, currentArchived: boolean) => {
    try {
      await archiveToggle({ id, isArchived: !currentArchived });
    } catch {
      // The mutation has already rolled back and told the user.
    }
  }, [archiveToggle]);

  const handlePublishToSocial = useCallback(async (noteId: string, accountIds: string[]) => {
    const response = await fetch('/api/social/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ noteId, accountIds, requestId: crypto.randomUUID() }),
    });
    const data = await response.json();
    if (!response.ok) {
      throw new Error(data.error || 'Could not publish to selected social networks.');
    }
    return data.results as Array<{
      accountId: string;
      provider: string;
      displayName: string;
      status: string;
      message: string;
    }>;
  }, []);

  const handleRestore = useCallback(async (id: string) => {
    try {
      const restored = await restoreNote(id);
      if (!user) rememberGuestNote(restored);
      onNoteRestored(restored);
      toast.success('Note restored');
    } catch {
      // The mutation has already told the user.
    }
  }, [onNoteRestored, restoreNote, user]);
  const handleRestoreRef = useRef(handleRestore);
  handleRestoreRef.current = handleRestore;

  const handleMoveToTrash = useCallback(async (id: string) => {
    // Restoring must bring back what is on screen, so unsaved edits go first.
    if (selectedNote?.id === id && editorRef.current && !(await editorRef.current.flush())) {
      toast.error('Your latest changes are not saved yet, so the note was not deleted.');
      return;
    }
    try {
      await deleteNote({ id });
    } catch {
      return; // The mutation has already rolled back and told the user.
    }
    if (!user) deleteGuestSavedNote(id);
    onNoteDeleted(id);
    toast.info('Moved to trash', 10_000, {
      label: 'Undo',
      // The toast outlives this render, and Undo depends on where the user is by then.
      onClick: () => { void handleRestoreRef.current(id); },
    });
  }, [deleteNote, editorRef, onNoteDeleted, selectedNote, user]);

  const handleDeleteForever = useCallback(async () => {
    if (!noteToDeleteId) return;
    try {
      await deleteNote({ id: noteToDeleteId, permanent: true });
    } catch {
      return; // The mutation has already rolled back and told the user.
    }
    clearDraftBackup(noteToDeleteId);
    setNoteToDeleteId(null);
    onNoteDeleted(noteToDeleteId);
    toast.info('Note deleted forever');
  }, [deleteNote, noteToDeleteId, onNoteDeleted, setNoteToDeleteId]);

  const handleLogout = useCallback(async () => {
    setLogoutError(null);
    if (editorRef.current && !(await editorRef.current.flush())) {
      setLogoutError('Your latest changes are not saved yet. Check your connection, then sign out again.');
      return;
    }
    try {
      const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
      });
      if (!response.ok) throw new Error('The server could not revoke this session.');
      broadcastExpired();
    } catch (error) {
      console.error('Sign out failed:', error);
      setLogoutError('Sign out failed. Your session is still active; please try again.');
      return;
    }
    // Everything is on the server, so leave no note text behind on a shared computer.
    clearAllDraftBackups();
    clearCachedNotes();
    onExitWorkspace();
  }, [broadcastExpired, clearCachedNotes, editorRef, onExitWorkspace]);

  return {
    logoutError,
    handleSaveNote,
    handleArchiveToggle,
    handlePublishToSocial,
    handleMoveToTrash,
    handleRestore,
    handleDeleteForever,
    handleLogout,
  };
}
