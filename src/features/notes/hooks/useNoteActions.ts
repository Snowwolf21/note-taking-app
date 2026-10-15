'use client';

import { useCallback, useState } from 'react';
import { useAppStore, type AuthUser } from '@/store/useAppStore';
import type { NoteItem } from '@/components/NoteList';
import { saveGuestSavedNote, deleteGuestSavedNote } from '@/lib/guest-notes';
import { toast } from '@/store/useToastStore';

interface NotePayload {
  id?: string;
  title: string;
  content: string;
  tags: string[];
  isArchived: boolean;
  isDraft: boolean;
}

interface UseNoteActionsOptions {
  user: AuthUser | null;
  notes?: NoteItem[];
  saveNote: (payload: NotePayload) => Promise<NoteItem>;
  archiveToggle: (input: { id: string; isArchived: boolean }) => Promise<void>;
  deleteNote: (id: string) => Promise<void>;
  clearCachedNotes: () => void;
  saveDraftBeforeLeaving: () => Promise<boolean>;
  onExitWorkspace: () => void;
  broadcastExpired: () => void;
}

export function useNoteActions({
  user,
  notes = [],
  saveNote,
  archiveToggle,
  deleteNote,
  clearCachedNotes,
  saveDraftBeforeLeaving,
  onExitWorkspace,
  broadcastExpired,
}: UseNoteActionsOptions) {
  const setActiveView = useAppStore((state) => state.setActiveView);
  const setActiveTag = useAppStore((state) => state.setActiveTag);
  const setSearchQuery = useAppStore((state) => state.setSearchQuery);
  const selectedNoteId = useAppStore((state) => state.selectedNoteId);
  const setSelectedNoteId = useAppStore((state) => state.setSelectedNoteId);
  const setIsNewNoteMode = useAppStore((state) => state.setIsNewNoteMode);
  const openAuthModal = useAppStore((state) => state.openAuthModal);
  const noteToDeleteId = useAppStore((state) => state.noteToDeleteId);
  const setNoteToDeleteId = useAppStore((state) => state.setNoteToDeleteId);
  const [logoutError, setLogoutError] = useState<string | null>(null);

  const handleSaveNote = useCallback(async (noteData: NotePayload & { isDraft: false }) => {
    const saved = await saveNote(noteData);

    if (!user) {
      saveGuestSavedNote({
        id: saved.id,
        title: saved.title,
        content: saved.content,
        tags: saved.tags,
        isArchived: saved.isArchived,
      });
      toast.success('Saved! Create a free account to sync across devices.');
    }

    setActiveView(noteData.isArchived ? 'archived' : 'all');
    setActiveTag(null);
    setSearchQuery('');
    setIsNewNoteMode(false);
  }, [saveNote, setActiveTag, setActiveView, setIsNewNoteMode, setSearchQuery, user]);

  const handleSaveDraft = useCallback(async (noteData: NotePayload & { isArchived: false; isDraft: true }) => {
    if (!user) {
      openAuthModal('login');
      throw new Error('Sign in to save drafts.');
    }
    return saveNote(noteData);
  }, [openAuthModal, saveNote, user]);

  const handleDraftSaved = useCallback((draft: NoteItem) => {
    setActiveView('drafts');
    setActiveTag(null);
    setSearchQuery('');
    setSelectedNoteId(draft.id);
    setIsNewNoteMode(false);
  }, [setActiveTag, setActiveView, setIsNewNoteMode, setSearchQuery, setSelectedNoteId]);

  const handleArchiveToggle = useCallback(async (id: string, currentArchived: boolean) => {
    await archiveToggle({ id, isArchived: !currentArchived });
  }, [archiveToggle]);

  const handlePublishToSocial = useCallback(async (noteId: string, accountIds: string[]) => {
    if (!user) {
      openAuthModal('login');
      throw new Error('Sign in to publish to social networks.');
    }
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
  }, [openAuthModal, user]);

  const handleDeleteConfirm = useCallback(async () => {
    if (!noteToDeleteId) return;

    // Find the note to prepare undo backup
    const targetNote = notes.find((n) => n.id === noteToDeleteId);
    const noteBackup = targetNote
      ? {
          title: targetNote.title,
          content: targetNote.content,
          tags: Array.isArray(targetNote.tags) ? targetNote.tags : [],
          isArchived: targetNote.isArchived ?? false,
          isDraft: targetNote.isDraft ?? false,
        }
      : null;

    try {
      await deleteNote(noteToDeleteId);
      if (!user) {
        deleteGuestSavedNote(noteToDeleteId);
      }
      if (selectedNoteId === noteToDeleteId) setSelectedNoteId(null);
      setNoteToDeleteId(null);

      if (noteBackup) {
        toast.info('Note deleted', 5000, {
          label: 'Undo',
          onClick: async () => {
            try {
              const restored = await saveNote({
                title: noteBackup.title,
                content: noteBackup.content,
                tags: noteBackup.tags,
                isArchived: noteBackup.isArchived,
                isDraft: noteBackup.isDraft,
              });
              if (!user) {
                saveGuestSavedNote(restored);
              }
              setSelectedNoteId(restored.id);
              toast.success('Note restored');
            } catch {
              toast.error('Could not restore note');
            }
          },
        });
      } else {
        toast.info('Note deleted');
      }
    } catch {
      toast.error('Could not delete note');
    }
  }, [deleteNote, noteToDeleteId, notes, saveNote, selectedNoteId, setNoteToDeleteId, setSelectedNoteId, user]);

  const handleLogout = useCallback(async () => {
    if (!(await saveDraftBeforeLeaving())) return;
    setLogoutError(null);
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
    clearCachedNotes();
    setActiveView('all');
    setActiveTag(null);
    setSearchQuery('');
    setSelectedNoteId(null);
    setIsNewNoteMode(false);
    onExitWorkspace();
  }, [
    broadcastExpired,
    clearCachedNotes,
    onExitWorkspace,
    saveDraftBeforeLeaving,
    setActiveTag,
    setActiveView,
    setIsNewNoteMode,
    setSearchQuery,
    setSelectedNoteId,
  ]);

  return {
    logoutError,
    handleSaveNote,
    handleSaveDraft,
    handleDraftSaved,
    handleArchiveToggle,
    handlePublishToSocial,
    handleDeleteConfirm,
    handleLogout,
  };
}
