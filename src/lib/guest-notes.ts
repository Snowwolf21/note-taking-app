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
  // A random UUID, like the server's, so two notes can never share an id.
  const id = input.id || crypto.randomUUID();
  const now = new Date().toISOString();

  const note: NoteItem = {
    id,
    title: input.title.trim(),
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

let migrationInFlight: Promise<number> | null = null;

/**
 * Imports local guest notes into the signed-in account and returns how many were imported.
 * A note leaves local storage only once the server has accepted it, so a failed import can be
 * retried. Overlapping calls share one run so nothing is imported twice.
 */
export function migrateGuestNotesToAccount(): Promise<number> {
  migrationInFlight ??= runMigration().finally(() => {
    migrationInFlight = null;
  });
  return migrationInFlight;
}

async function runMigration(): Promise<number> {
  let migratedCount = 0;
  for (const note of getGuestSavedNotes()) {
    try {
      // Signing in with a password already moves guest notes on the server; importing those again
      // would duplicate them. Anything the account cannot open still has to be imported.
      const existing = await fetch(`/api/notes/${encodeURIComponent(note.id)}`);
      if (existing.ok) {
        deleteGuestSavedNote(note.id);
        continue;
      }
      if (existing.status !== 404 && existing.status !== 403) {
        throw new Error(`Lookup failed with status ${existing.status}`);
      }
      const response = await fetch('/api/notes', {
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
      if (!response.ok) throw new Error(`Import failed with status ${response.status}`);
      deleteGuestSavedNote(note.id);
      migratedCount++;
    } catch (err) {
      console.warn('[GuestMigration] Kept a guest note locally after a failed import:', err);
    }
  }
  return migratedCount;
}
