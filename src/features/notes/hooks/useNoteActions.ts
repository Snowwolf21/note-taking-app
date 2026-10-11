'use client';

import { useCallback, useState } from 'react';
import { useAppStore, type AuthUser } from '@/store/useAppStore';
import type { NoteItem } from '@/components/NoteList';
import { saveGuestSavedNote } from '@/lib/guest-notes';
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
    if (!user) {
      saveGuestSavedNote({
        id: noteData.id,
        title: noteData.title,
        content: noteData.content,
        tags: noteData.tags,
        isArchived: noteData.isArchived,
      });
      toast.success('Saved locally! Create a free account to sync across devices.');
      setActiveView(noteData.isArchived ? 'archived' : 'all');
      setActiveTag(null);
      setSearchQuery('');
      setIsNewNoteMode(false);
      return;
    }
    await saveNote(noteData);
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
    if (!user) {
      openAuthModal('login');
      return;
    }
    await archiveToggle({ id, isArchived: !currentArchived });
  }, [archiveToggle, openAuthModal, user]);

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
    if (!user) {
      openAuthModal('login');
      return;
    }
    await deleteNote(noteToDeleteId);
    if (selectedNoteId === noteToDeleteId) setSelectedNoteId(null);
    setNoteToDeleteId(null);
  }, [deleteNote, noteToDeleteId, openAuthModal, selectedNoteId, setNoteToDeleteId, setSelectedNoteId, user]);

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
