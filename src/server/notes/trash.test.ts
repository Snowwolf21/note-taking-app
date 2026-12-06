import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '@/test/database';
import { TRASH_RETENTION_DAYS } from '@/lib/trash';

const session = vi.hoisted(() => ({ user: null as { id: string } | null, guestId: 'guest_1' }));
vi.mock('@/lib/auth', () => ({
  getCurrentUser: async () => session.user,
  getOrCreateGuestId: async () => session.guestId,
}));
vi.mock('next/headers', () => ({ cookies: async () => ({ has: () => true, get: () => undefined, set: () => undefined }) }));

let removeDatabase: () => void;
let db: typeof import('@/lib/db')['db'];
let list: typeof import('./collection');
let single: typeof import('./item');

beforeAll(async () => {
  removeDatabase = await createTestDatabase();
  ({ db } = await import('@/lib/db'));
  list = await import('./collection');
  single = await import('./item');
});
afterAll(async () => {
  await db.$disconnect();
  removeDatabase();
});

const call = async (method: 'GET' | 'PUT' | 'PATCH' | 'DELETE', id: string, body?: unknown, query = '') => {
  const request = new Request(`http://localhost/api/notes/${id}${query}`, {
    method, body: body ? JSON.stringify(body) : undefined,
  });
  return single[method](request, { params: Promise.resolve({ id }) });
};
const fetchList = async (query = '') => (await list.GET(new Request(`http://localhost/api/notes${query}`))).json();
const ids = (data: { notes: { id: string }[] }) => data.notes.map((note) => note.id);
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

describe.each(['signed-in user', 'guest'])('trash for a %s', (kind) => {
  beforeEach(async () => {
    await db.socialPost.deleteMany();
    await db.note.deleteMany();
    await db.user.deleteMany();
    session.user = null;
    if (kind !== 'guest') session.user = await db.user.create({ data: { id: 'u1', email: 'a@example.com', passwordHash: 'x' } });
    const owner = session.user ? { userId: 'u1' } : { guestId: session.guestId };
    await db.note.createMany({
      data: [
        { id: 'keep', title: 'Keep', content: 'text', ...owner },
        { id: 'n', title: 'Plan', content: 'text', isArchived: true, updatedAt: daysAgo(3), ...owner },
        { id: 'other', title: 'Not mine', content: 'text', guestId: 'guest_2', deletedAt: daysAgo(1) },
      ],
    });
  });

  it('keeps a deleted note in the trash and out of every other list and count', async () => {
    expect((await call('DELETE', 'n')).status).toBe(200);
    expect(ids(await fetchList('?archived=true'))).toEqual([]);
    expect(ids(await fetchList('?archived=true&search=Plan'))).toEqual([]);
    const trash = await fetchList('?view=trash');
    expect(ids(trash)).toEqual(['n']);
    expect(trash.counts).toEqual({ all: 1, archived: 0, drafts: 0, trash: 1 });
  });

  it('restores the same note with its status and date', async () => {
    const before = await db.note.findUniqueOrThrow({ where: { id: 'n' } });
    await call('DELETE', 'n');
    expect((await call('PATCH', 'n', { restore: true })).status).toBe(200);
    expect(await db.note.findUnique({ where: { id: 'n' } })).toEqual(before);
  });

  it('does not change a note while it is in the trash', async () => {
    await call('DELETE', 'n');
    expect((await call('PUT', 'n', { content: 'late autosave' })).status).toBe(409);
    expect((await call('PATCH', 'n', { isArchived: false })).status).toBe(409);
    expect(await db.note.findUnique({ where: { id: 'n' } })).toMatchObject({ content: 'text', isArchived: true });
  });

  it('only deletes forever from the trash, and only when asked to', async () => {
    expect((await call('DELETE', 'n', undefined, '?permanent=true')).status).toBe(409);
    await call('DELETE', 'n');
    await call('DELETE', 'n'); // A repeated click must not destroy the note.
    expect(await db.note.count({ where: { id: 'n' } })).toBe(1);
    expect((await call('DELETE', 'n', undefined, '?permanent=true')).status).toBe(200);
    expect(await db.note.count({ where: { id: 'n' } })).toBe(0);
  });

  it('gives every new note its own id, and removes the id when deleted forever', async () => {
    const created: string[] = [];
    for (let i = 0; i < 20; i++) {
      const response = await list.POST(new Request('http://localhost/api/notes', { method: 'POST', body: JSON.stringify({ title: 'Same', content: 'same' }) }));
      created.push((await response.json()).note.id);
    }
    expect(new Set(created).size).toBe(20);
    for (const id of created) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);

    const [gone] = created;
    await call('DELETE', gone);
    expect((await call('DELETE', gone, undefined, '?permanent=true')).status).toBe(200);
    expect(await db.note.count({ where: { id: gone } })).toBe(0);
    expect((await call('GET', gone)).status).toBe(404);
    expect(ids(await fetchList('?view=trash'))).not.toContain(gone);
  });

  it('clears the note from posts that were published from it when it is deleted forever', async () => {
    if (!session.user) return; // Only accounts publish.
    await db.socialPost.create({ data: { userId: 'u1', noteId: 'n', requestId: 'r1', status: 'PUBLISHED' } });
    await call('DELETE', 'n');
    await call('DELETE', 'n', undefined, '?permanent=true');
    expect((await db.socialPost.findFirstOrThrow()).noteId).toBeNull();
  });

  it('removes only its own notes, after the retention period', async () => {
    await db.note.update({ where: { id: 'n' }, data: { deletedAt: daysAgo(TRASH_RETENTION_DAYS + 1) } });
    await db.note.update({ where: { id: 'keep' }, data: { deletedAt: daysAgo(TRASH_RETENTION_DAYS - 1) } });
    await db.note.update({ where: { id: 'other' }, data: { deletedAt: daysAgo(TRASH_RETENTION_DAYS + 1) } });
    expect(ids(await fetchList('?view=trash'))).toEqual(['keep']);
    expect(await db.note.count({ where: { id: 'n' } })).toBe(0);
    expect(await db.note.count({ where: { id: 'other' } })).toBe(1);
  });

  it('refuses to touch somebody else’s trash', async () => {
    expect((await call('PATCH', 'other', { restore: true })).status).toBe(404);
    expect((await call('DELETE', 'other', undefined, '?permanent=true')).status).toBe(404);
    expect(await db.note.findUnique({ where: { id: 'other' } })).toMatchObject({ deletedAt: expect.any(Date) });
  });
});
