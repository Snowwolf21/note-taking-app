import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  getGuestSavedNotes,
  saveGuestSavedNote,
  deleteGuestSavedNote,
  clearGuestSavedNotes,
  migrateGuestNotesToAccount,
} from './guest-notes';

describe('Guest Notes Utility (Local-First Onboarding)', () => {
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
    });
  });

  it('starts with an empty guest note list', () => {
    expect(getGuestSavedNotes()).toEqual([]);
  });

  it('saves and updates guest notes in localStorage', () => {
    const note = saveGuestSavedNote({
      title: 'Guest Note 1',
      content: 'Exploring the app without an account',
      tags: ['guest', 'test'],
      isArchived: false,
    });

    expect(note.id).toBeDefined();
    expect(note.title).toBe('Guest Note 1');

    const allNotes = getGuestSavedNotes();
    expect(allNotes.length).toBe(1);
    expect(allNotes[0].title).toBe('Guest Note 1');

    // Update existing note
    const updated = saveGuestSavedNote({
      id: note.id,
      title: 'Updated Guest Note',
      content: 'Updated content',
      tags: ['updated'],
      isArchived: true,
    });

    expect(updated.title).toBe('Updated Guest Note');
    const updatedList = getGuestSavedNotes();
    expect(updatedList.length).toBe(1);
    expect(updatedList[0].title).toBe('Updated Guest Note');
    expect(updatedList[0].isArchived).toBe(true);
  });

  it('deletes a guest note by id', () => {
    const note = saveGuestSavedNote({
      title: 'To Delete',
      content: 'Content',
      tags: [],
      isArchived: false,
    });

    expect(getGuestSavedNotes().length).toBe(1);
    deleteGuestSavedNote(note.id);
    expect(getGuestSavedNotes().length).toBe(0);
  });

  it('migrates guest notes to server API and clears local storage', async () => {
    saveGuestSavedNote({
      title: 'Migrate Me 1',
      content: 'Content 1',
      tags: [],
      isArchived: false,
    });
    saveGuestSavedNote({
      title: 'Migrate Me 2',
      content: 'Content 2',
      tags: [],
      isArchived: false,
    });

    expect(getGuestSavedNotes().length).toBe(2);

    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => (init ? { ok: true } : { ok: false, status: 404 })));

    const migrated = await migrateGuestNotesToAccount();
    expect(migrated).toBe(2);
    expect(getGuestSavedNotes().length).toBe(0);
  });

  it('keeps notes whose import failed so they can be retried', async () => {
    saveGuestSavedNote({ id: 'ok', title: 'Imported', content: '', tags: [], isArchived: false });
    saveGuestSavedNote({ id: 'bad', title: 'Rejected', content: '', tags: [], isArchived: false });
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => (init
      ? { ok: !String(init.body).includes('Rejected'), status: 500 }
      : { ok: false, status: 404 })));

    expect(await migrateGuestNotesToAccount()).toBe(1);
    expect(getGuestSavedNotes().map((note) => note.id)).toEqual(['bad']);
  });

  it('does not import twice when called concurrently', async () => {
    saveGuestSavedNote({ title: 'Once', content: '', tags: [], isArchived: false });
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => (init ? { ok: true } : { ok: false, status: 404 }));
    vi.stubGlobal('fetch', fetchMock);

    await Promise.all([migrateGuestNotesToAccount(), migrateGuestNotesToAccount()]);
    expect(fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST')).toHaveLength(1);
  });

  it('skips notes the account already owns, and keeps them if that cannot be checked', async () => {
    saveGuestSavedNote({ id: 'claimed', title: 'Claimed', content: '', tags: [], isArchived: false });
    saveGuestSavedNote({ id: 'unknown', title: 'Unknown', content: '', tags: [], isArchived: false });
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) =>
      url.endsWith('claimed') ? { ok: true } : { ok: false, status: 500 });
    vi.stubGlobal('fetch', fetchMock);

    expect(await migrateGuestNotesToAccount()).toBe(0);
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
    expect(getGuestSavedNotes().map((note) => note.id)).toEqual(['unknown']);
  });
});
