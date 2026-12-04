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

beforeAll(async () => {
  removeDatabase = await createTestDatabase();
  ({ db } = await import('@/lib/db'));
  list = await import('./collection');
});
afterAll(async () => {
  await db.$disconnect();
  removeDatabase();
});

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);
const fetchList = async (query = '') => (await list.GET(new Request(`http://localhost/api/notes${query}`))).json();

describe('listing notes', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    await db.note.deleteMany();
    await db.user.deleteMany();
    session.user = await db.user.create({ data: { id: 'u1', email: 'a@example.com', passwordHash: 'x' } });
    await db.note.createMany({
      data: [
        { id: 'a', title: 'A', content: '', userId: 'u1' },
        { id: 'b', title: 'B', content: '', userId: 'u1' },
        { id: 'arch', title: 'Arch', content: '', userId: 'u1', isArchived: true },
        { id: 'draft', title: 'Draft', content: '', userId: 'u1', isDraft: true },
        { id: 'bin', title: 'Bin', content: '', userId: 'u1', deletedAt: daysAgo(1) },
        { id: 'old', title: 'Old', content: '', userId: 'u1', deletedAt: daysAgo(TRASH_RETENTION_DAYS + 1) },
        { id: 'theirs', title: 'Theirs', content: '', guestId: 'guest_2' },
      ],
    });
  });

  it('counts every view correctly after removing expired trash', async () => {
    const data = await fetchList();
    expect(data.counts).toEqual({ all: 2, archived: 1, drafts: 1, trash: 1 });
    expect(await db.note.count({ where: { id: 'old' } })).toBe(0);
  });

  it('reads with four queries and writes nothing when no trash has expired', async () => {
    await db.note.delete({ where: { id: 'old' } });
    const calls: string[] = [];
    const delegate = db.note as unknown as Record<string, (...args: unknown[]) => unknown>;
    for (const method of ['findMany', 'findFirst', 'count', 'aggregate', 'groupBy', 'deleteMany', 'createMany', 'create', 'update']) {
      const original = delegate[method].bind(db.note);
      vi.spyOn(delegate, method).mockImplementation((...args: unknown[]) => {
        calls.push(method);
        return original(...args);
      });
    }

    const data = await fetchList();
    expect(data.counts).toEqual({ all: 2, archived: 1, drafts: 1, trash: 1 });
    expect(calls.sort()).toEqual(['aggregate', 'count', 'findMany', 'groupBy']);
  });
});

describe('list queries use an index for the owner, trash state and date', () => {
  // The shape of the list query: one owner, live notes, newest first.
  it.each([
    ['userId', 'Note_userId_deletedAt_updatedAt_idx'],
    ['guestId', 'Note_guestId_deletedAt_updatedAt_idx'],
  ])('by %s', async (column, index) => {
    const plan = await db.$queryRawUnsafe<{ detail: string }[]>(
      `EXPLAIN QUERY PLAN SELECT * FROM "Note" WHERE "${column}" = ? AND "deletedAt" IS NULL AND "isDraft" = 0 ORDER BY "updatedAt" DESC LIMIT 51`,
      'x',
    );
    const details = plan.map((step) => step.detail).join('\n');
    expect(details).toContain(index);
    expect(details).not.toMatch(/SCAN "?Note"?(?! USING)|USE TEMP B-TREE FOR ORDER BY/);
  });
});
