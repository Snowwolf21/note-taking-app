import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '@/test/database';

/**
 * SQLite has no row-level security: the app connects as one database user that can read every row. Each person's
 * notes are kept apart by the owner filter every note query includes (src/lib/note-ownership.ts). These tests try
 * every way in as everyone who should not get in, and check the source for a note query that leaves the filter out.
 */
const session = vi.hoisted(() => ({ user: null as { id: string } | null, guestId: 'guest_A' }));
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

type Who = 'alice' | 'bob' | 'guestA' | 'guestB';
const as = (who: Who) => {
  session.user = who === 'alice' ? { id: 'ua' } : who === 'bob' ? { id: 'ub' } : null;
  session.guestId = who === 'guestB' ? 'guest_B' : 'guest_A';
};
const call = async (method: 'GET' | 'PUT' | 'PATCH' | 'DELETE', id: string, body?: unknown, query = '') =>
  single[method](new Request(`http://localhost/api/notes/${id}${query}`, { method, body: body ? JSON.stringify(body) : undefined }), { params: Promise.resolve({ id }) });
const listIds = async (query = '') => {
  const data = await (await list.GET(new Request(`http://localhost/api/notes${query}`))).json();
  return { ids: (data.notes as { id: string }[]).map(n => n.id).sort(), counts: data.counts };
};

/** Who owns what. STRAY has an account and a stale guest id, which sign-in never leaves behind but must not leak. */
const OWNED: Record<Who, string[]> = { alice: ['A', 'A_ARCHIVED', 'A_DRAFT', 'A_TRASH', 'STRAY'], bob: [], guestA: ['G', 'G_TRASH'], guestB: [] };
const ALL = Object.values(OWNED).flat();

beforeEach(async () => {
  await db.socialPost.deleteMany();
  await db.note.deleteMany();
  await db.user.deleteMany();
  await db.user.createMany({ data: [{ id: 'ua', email: 'a@example.com', passwordHash: 'x' }, { id: 'ub', email: 'b@example.com', passwordHash: 'x' }] });
  const note = (id: string, owner: object, extra: object = {}) => ({ id, title: `secret ${id}`, content: 'private', tags: '["shared"]', ...owner, ...extra });
  await db.note.createMany({ data: [
    note('A', { userId: 'ua' }),
    note('A_ARCHIVED', { userId: 'ua' }, { isArchived: true }),
    note('A_DRAFT', { userId: 'ua' }, { isDraft: true }),
    note('A_TRASH', { userId: 'ua' }, { deletedAt: new Date() }),
    note('STRAY', { userId: 'ua', guestId: 'guest_A' }),
    note('G', { guestId: 'guest_A' }),
    note('G_TRASH', { guestId: 'guest_A' }, { deletedAt: new Date() }),
  ] });
});

const attempts = (Object.keys(OWNED) as Who[]).flatMap(who => ALL.filter(id => !OWNED[who].includes(id)).map(id => [who, id] as const));

describe('a note that is not yours', () => {
  it.each(attempts)('%s cannot read, edit, archive, restore, trash or delete note %s', async (who, id) => {
    as(who);
    const before = await db.note.findUniqueOrThrow({ where: { id } });
    for (const response of [
      await call('GET', id),
      await call('PUT', id, { content: 'overwritten', title: 'overwritten' }),
      await call('PATCH', id, { isArchived: true }),
      await call('PATCH', id, { restore: true }),
      await call('DELETE', id),
      await call('DELETE', id, undefined, '?permanent=true'),
    ]) {
      // Exactly like a missing note, so ids reveal nothing.
      expect(response.status).toBe(404);
    }
    expect(await db.note.findUniqueOrThrow({ where: { id } })).toEqual(before);
  });

  it('is answered exactly like a note that does not exist', async () => {
    as('bob');
    const foreign = await call('GET', 'A');
    const missing = await call('GET', 'no-such-note');
    expect(await foreign.json()).toEqual(await missing.json());
  });
});

describe('every list', () => {
  it.each(['alice', 'bob', 'guestA', 'guestB'] as Who[])('shows %s only their own notes, in every view, search and count', async who => {
    as(who);
    const mine = new Set(OWNED[who]);
    const views = ['', '?archived=true', '?view=trash', '?search=secret', '?tag=shared', ...(session.user ? ['?view=drafts'] : [])];
    for (const view of views) {
      const { ids, counts } = await listIds(view);
      expect(ids.filter(id => !mine.has(id)), `view ${view || '(all)'}`).toEqual([]);
      const total = counts.all + counts.archived + counts.drafts + counts.trash;
      expect(total).toBeLessThanOrEqual(mine.size);
    }
  });

  it('never shows a guest a note that moved to an account, even with their guest id still on it', async () => {
    as('guestA');
    expect((await listIds('?search=STRAY')).ids).toEqual([]);
    expect((await call('GET', 'STRAY')).status).toBe(404);
    as('alice');
    expect((await call('GET', 'STRAY')).status).toBe(200);
  });
});

describe('a new note', () => {
  it('belongs to whoever created it, whatever owner the request claims', async () => {
    as('guestB');
    const response = await list.POST(new Request('http://localhost/api/notes', {
      method: 'POST', body: JSON.stringify({ title: 'mine', content: 'x', userId: 'ua', guestId: 'guest_A' }),
    }));
    expect(response.ok).toBe(true);
    const { note } = await response.json();
    expect(await db.note.findUniqueOrThrow({ where: { id: note.id } })).toMatchObject({ userId: null, guestId: 'guest_B' });
    as('alice');
    expect((await call('GET', note.id)).status).toBe(404);
  });
});

describe('the source', () => {
  it('has no note query that leaves out the owner', () => {
    // Every query on notes names its owner (ownedNoteWhere, getNoteOwnerWhere, ownerWhere, userId or guestId) in its where clause.
    // Maintenance jobs that work across owners go in the list below, with the reason.
    const ACROSS_OWNERS = new Set([
      'src/server/maintenance/cleanup.ts', // deletes expired guest notes, whoever they belong to
      'src/server/maintenance/restore-drill.ts', // counts every note in a restored copy to prove the backup is whole
    ]);
    const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', 'src'], { encoding: 'utf8' })
      .split('\n').filter(f => /\.tsx?$/.test(f) && !/\.test\./.test(f) && !ACROSS_OWNERS.has(f));
    const unscoped: string[] = [];
    for (const file of files) {
      const source = readFileSync(file, 'utf8');
      for (const match of source.matchAll(/\b\w+\.note\.(\w+)\(/g)) {
        if (['create', 'createMany'].includes(match[1])) continue;
        const call = source.slice(match.index, source.indexOf('\n    })', match.index) + 1 || match.index + 600).slice(0, 600);
        const where = /where:\s*([^\n]*)/.exec(call)?.[1] ?? '(none)';
        if (!/ownedNoteWhere|getNoteOwnerWhere|ownerWhere|whereClause|userId|guestId/.test(where)) {
          const line = source.slice(0, match.index).split('\n').length;
          unscoped.push(`${file}:${line} note.${match[1]} where ${where}`);
        }
      }
    }
    expect(unscoped).toEqual([]);
  });
});
