export interface LocalDraftBackup {
  id: string; // note ID or 'new_note'
  title: string;
  content: string;
  tags: string[];
  updatedAt: number; // Date.now()
}

const BACKUP_PREFIX = 'inkwell_draft_backup_';

export function getBackupStorageKey(noteId: string | null | undefined): string {
  return `${BACKUP_PREFIX}${noteId || 'new_note'}`;
}

function isStorageAvailable(): boolean {
  try {
    return typeof localStorage !== 'undefined';
  } catch {
    return false;
  }
}

/**
 * Saves an unsaved draft backup to localStorage.
 * Handles storage quota gracefully.
 */
export function saveDraftBackup(
  noteId: string | null | undefined,
  data: { title: string; content: string; tags: string[] }
): boolean {
  if (!isStorageAvailable()) return false;

  // Don't save empty drafts
  if (!data.title.trim() && !data.content.trim() && data.tags.length === 0) {
    return false;
  }

  const key = getBackupStorageKey(noteId);
  const backup: LocalDraftBackup = {
    id: noteId || 'new_note',
    title: data.title,
    content: data.content,
    tags: data.tags,
    updatedAt: Date.now(),
  };

  try {
    localStorage.setItem(key, JSON.stringify(backup));
    return true;
  } catch (error) {
    // If QuotaExceededError, clean up stale backups older than 7 days
    try {
      cleanupOldBackups(7 * 24 * 60 * 60 * 1000);
      localStorage.setItem(key, JSON.stringify(backup));
      return true;
    } catch {
      console.warn('[DraftBackup] Local storage quota reached. Could not save backup.');
      return false;
    }
  }
}

/**
 * Retrieves a saved local draft backup for a given note.
 */
export function getDraftBackup(noteId: string | null | undefined): LocalDraftBackup | null {
  if (!isStorageAvailable()) return null;

  const key = getBackupStorageKey(noteId);
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalDraftBackup;
    if (typeof parsed?.updatedAt === 'number' && typeof parsed?.content === 'string') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Deletes a local draft backup once successfully saved to the server.
 */
export function clearDraftBackup(noteId: string | null | undefined): void {
  if (!isStorageAvailable()) return;
  const key = getBackupStorageKey(noteId);
  try {
    localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

/** Deletes every local draft backup, for example when signing out. */
export function clearAllDraftBackups(): void {
  if (!isStorageAvailable()) return;
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key?.startsWith(BACKUP_PREFIX)) localStorage.removeItem(key);
    }
  } catch {
    // ignore storage access issues
  }
}

/**
 * Checks if a local backup is newer than the note's remote updatedAt date.
 */
export function isBackupNewer(backup: LocalDraftBackup, remoteUpdatedAt: string | Date | undefined): boolean {
  if (!remoteUpdatedAt) return true;
  const remoteTime = new Date(remoteUpdatedAt).getTime();
  // Buffer of 2 seconds to avoid false positives on immediate reload after save
  return backup.updatedAt > remoteTime + 2000;
}

/**
 * Clean up old backups older than maxAgeMs.
 */
export function cleanupOldBackups(maxAgeMs = 7 * 24 * 60 * 60 * 1000): void {
  if (!isStorageAvailable()) return;
  const now = Date.now();
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key && key.startsWith(BACKUP_PREFIX)) {
        try {
          const item = JSON.parse(localStorage.getItem(key) || '{}');
          if (item?.updatedAt && now - item.updatedAt > maxAgeMs) {
            localStorage.removeItem(key);
          }
        } catch {
          // corrupt item, remove it
          localStorage.removeItem(key);
        }
      }
    }
  } catch {
    // ignore storage access issues
  }
}
