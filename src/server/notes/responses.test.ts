import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '@/test/database';

const session = vi.hoisted(() => ({ user: null as { id: string } | null, guestId: 'guest_secret-cookie-value' }));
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

const NOTE_FIELDS = ['content', 'createdAt', 'deletedAt', 'id', 'isArchived', 'isDraft', 'tags', 'title', 'updatedAt'];
const longNote = `# Heading\n\n**Bold** start of a long note. ${'word '.repeat(10_000)}`;
const params = { params: Promise.resolve({ id: 'n' }) };
const json = (method: string, body: unknown) =>
  new Request('http://localhost/api/notes/n', { method, body: JSON.stringify(body) });

describe.each(['guest', 'signed-in user'])('note responses for a %s', (kind) => {
  beforeEach(async () => {
    await db.note.deleteMany();
    await db.user.deleteMany();
    session.user = kind === 'guest' ? null : await db.user.create({ data: { id: 'u1', email: 'a@example.com', passwordHash: 'x' } });
    const owner = session.user ? { userId: 'u1' } : { guestId: session.guestId };
    await db.note.create({ data: { id: 'n', title: 'Long', content: longNote, tags: '["work"]', ...owner } });
  });

  it('never returns owner columns, so the guest cookie cannot be read from a response', async () => {
    const responses = [
      await single.GET(new Request('http://localhost/api/notes/n'), params),
      await single.PUT(json('PUT', { title: 'Edited' }), params),
      await single.PATCH(json('PATCH', { isArchived: true }), params),
      await list.POST(new Request('http://localhost/api/notes', { method: 'POST', body: JSON.stringify({ content: 'new' }) })),
      await list.GET(new Request('http://localhost/api/notes?archived=true')),
    ];
    for (const response of responses) {
      expect(response.status).toBe(200);
      const text = await response.text();
      expect(text).not.toContain(session.guestId);
      expect(text).not.toMatch(/"(userId|guestId)"/);
    }
  });

  it('returns exactly the note fields for a single note, with the full text', async () => {
    const { note } = await (await single.GET(new Request('http://localhost/api/notes/n'), params)).json();
    expect(Object.keys(note).sort()).toEqual(NOTE_FIELDS);
    expect(note.content).toBe(longNote);
    expect(note.tags).toEqual(['work']);
  });

  it('lists a short plain-text preview instead of the full text', async () => {
    const response = await list.GET(new Request('http://localhost/api/notes'));
    const text = await response.text();
    const [summary] = JSON.parse(text).notes;
    expect(Object.keys(summary).sort()).toEqual([...NOTE_FIELDS.filter((field) => field !== 'content'), 'preview'].sort());
    expect(summary.preview).toBe('Heading Bold start of a long note. word word word word word word word word word');
    expect(text.length).toBeLessThan(2_000);
  });
});

describe('another owner\'s note', () => {
  beforeEach(async () => {
    await db.note.deleteMany();
    session.user = null;
    await db.note.create({ data: { id: 'theirs', title: 'Private', content: 'secret', guestId: 'guest_someone-else' } });
  });

  const answer = async (method: 'GET' | 'PUT' | 'PATCH' | 'DELETE', id: string) => {
    const body = method === 'PUT' ? { title: 'x' } : method === 'PATCH' ? { isArchived: true } : undefined;
    const request = new Request(`http://localhost/api/notes/${id}`, { method, body: body && JSON.stringify(body) });
    const response = await single[method](request, { params: Promise.resolve({ id }) });
    const { error } = await response.json();
    return { status: response.status, error };
  };

  it.each(['GET', 'PUT', 'PATCH', 'DELETE'] as const)('gets the same %s answer as a note that does not exist', async (method) => {
    const theirs = await answer(method, 'theirs');
    expect(theirs).toEqual(await answer(method, 'no-such-note'));
    expect(theirs).toEqual({ status: 404, error: 'Note not found' });
    expect(await db.note.findUnique({ where: { id: 'theirs' } })).toMatchObject({ title: 'Private', isArchived: false, deletedAt: null });
  });
});
