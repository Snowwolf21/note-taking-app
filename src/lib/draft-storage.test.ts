import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  saveDraftBackup,
  getDraftBackup,
  clearDraftBackup,
  isBackupNewer,
  getBackupStorageKey,
} from './draft-storage';

describe('Draft Storage Utility (Local-First Backup)', () => {
  const mockStorage: Record<string, string> = {};

  beforeEach(() => {
    for (const key in mockStorage) {
      delete mockStorage[key];
    }

    vi.stubGlobal('localStorage', {
      getItem: vi.fn((key: string) => mockStorage[key] || null),
      setItem: vi.fn((key: string, value: string) => {
        mockStorage[key] = value;
      }),
      removeItem: vi.fn((key: string) => {
        delete mockStorage[key];
      }),
      key: vi.fn((index: number) => Object.keys(mockStorage)[index] || null),
      get length() {
        return Object.keys(mockStorage).length;
      },
    });
  });

  it('generates consistent backup storage keys', () => {
    expect(getBackupStorageKey('note-123')).toBe('inkwell_draft_backup_note-123');
    expect(getBackupStorageKey(null)).toBe('inkwell_draft_backup_new_note');
    expect(getBackupStorageKey(undefined)).toBe('inkwell_draft_backup_new_note');
  });

  it('saves and retrieves a local draft backup', () => {
    const saved = saveDraftBackup('note-123', {
      title: 'Offline Thoughts',
      content: 'Written while offline on a train',
      tags: ['travel', 'ideas'],
    });

    expect(saved).toBe(true);
    const backup = getDraftBackup('note-123');
    expect(backup).not.toBeNull();
    expect(backup?.title).toBe('Offline Thoughts');
    expect(backup?.content).toBe('Written while offline on a train');
    expect(backup?.tags).toEqual(['travel', 'ideas']);
    expect(typeof backup?.updatedAt).toBe('number');
  });

  it('skips saving completely empty drafts', () => {
    const saved = saveDraftBackup('note-empty', {
      title: '   ',
      content: '',
      tags: [],
    });

    expect(saved).toBe(false);
    expect(getDraftBackup('note-empty')).toBeNull();
  });

  it('clears a draft backup', () => {
    saveDraftBackup('note-456', {
      title: 'Temp Note',
      content: 'Will be deleted',
      tags: [],
    });

    expect(getDraftBackup('note-456')).not.toBeNull();
    clearDraftBackup('note-456');
    expect(getDraftBackup('note-456')).toBeNull();
  });

  it('accurately identifies whether a local backup is newer than the remote note', () => {
    const now = Date.now();
    const backup = {
      id: 'note-1',
      title: 'Newer Backup',
      content: 'Updated locally',
      tags: [],
      updatedAt: now,
    };

    // Remote was updated 10 seconds ago -> Backup is newer
    const olderRemote = new Date(now - 10000).toISOString();
    expect(isBackupNewer(backup, olderRemote)).toBe(true);

    // Remote was updated just now (within 2s buffer) or in future -> Backup is not newer
    const newerRemote = new Date(now + 5000).toISOString();
    expect(isBackupNewer(backup, newerRemote)).toBe(false);

    // No remote date -> Backup is newer
    expect(isBackupNewer(backup, undefined)).toBe(true);
  });
});
