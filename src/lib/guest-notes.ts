import type { NoteItem } from '@/components/NoteList';

const GUEST_SAVED_NOTES_KEY = 'inkwell_guest_saved_notes';

function isStorageAvailable(): boolean {
  try {
    return typeof localStorage !== 'undefined';
  } catch {
    return false;
  }
}

/**
 * Returns all notes created and saved locally by a guest.
 */
export function getGuestSavedNotes(): NoteItem[] {
  if (!isStorageAvailable()) return [];
  try {
    const raw = localStorage.getItem(GUEST_SAVED_NOTES_KEY);
    if (!raw) return [];
    const notes = JSON.parse(raw);
    return Array.isArray(notes) ? (notes as NoteItem[]) : [];
  } catch {
    return [];
  }
}

/**
 * Saves or updates a note created by a guest in localStorage.
 */
export function saveGuestSavedNote(input: {
  id?: string;
  title: string;
  content: string;
  tags: string[];
  isArchived: boolean;
}): NoteItem {
  if (!isStorageAvailable()) {
    throw new Error('Local storage is not available');
  }

  const existingNotes = getGuestSavedNotes();
  const id = input.id || `guest-note-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
  const now = new Date().toISOString();

  const note: NoteItem = {
    id,
    title: input.title.trim() || 'Untitled Note',
    content: input.content.trim(),
    tags: input.tags,
    isArchived: input.isArchived,
    isDraft: false,
    createdAt: now,
    updatedAt: now,
  };

  const index = existingNotes.findIndex((n) => n.id === id);
  let updatedList: NoteItem[];
  if (index >= 0) {
    updatedList = existingNotes.map((n) => (n.id === id ? { ...note, createdAt: n.createdAt } : n));
  } else {
    updatedList = [note, ...existingNotes];
  }

  localStorage.setItem(GUEST_SAVED_NOTES_KEY, JSON.stringify(updatedList));
  return note;
}

/**
 * Deletes a note from guest storage.
 */
export function deleteGuestSavedNote(id: string): void {
  if (!isStorageAvailable()) return;
  const existingNotes = getGuestSavedNotes();
  const updatedList = existingNotes.filter((n) => n.id !== id);
  localStorage.setItem(GUEST_SAVED_NOTES_KEY, JSON.stringify(updatedList));
}

/**
 * Clears all guest saved notes from localStorage.
 */
export function clearGuestSavedNotes(): void {
  if (!isStorageAvailable()) return;
  localStorage.removeItem(GUEST_SAVED_NOTES_KEY);
}

/**
 * Migrates local guest notes to a newly authenticated account.
 * Calls /api/v1/notes for each note and returns the number of notes migrated.
 */
export async function migrateGuestNotesToAccount(): Promise<number> {
  const guestNotes = getGuestSavedNotes();
  if (guestNotes.length === 0) return 0;

  let migratedCount = 0;
  for (const note of guestNotes) {
    try {
      const response = await fetch('/api/v1/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: note.title,
          content: note.content,
          tags: note.tags,
          isArchived: note.isArchived,
          isDraft: false,
        }),
      });

      if (response.ok) {
        migratedCount++;
      }
    } catch (err) {
      console.warn('[GuestMigration] Failed to migrate note:', note.title, err);
    }
  }

  // Once migrated, clear local guest notes
  clearGuestSavedNotes();
  return migratedCount;
}
