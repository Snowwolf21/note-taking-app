import { beforeEach, describe, expect, it, vi } from 'vitest';

const { db } = vi.hoisted(() => {
  const note = { create: vi.fn(), update: vi.fn(), findUnique: vi.fn() };
  return { db: { note, $transaction: (run: (tx: unknown) => unknown) => run({ note }) } };
});
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/auth', () => ({ getCurrentUser: async () => ({ id: 'u1' }), getOrCreateGuestId: vi.fn() }));

import { POST } from './route';
import { PUT } from './[id]/route';

const request = (method: string, body: unknown) =>
  new Request('http://localhost/api/v1/notes', { method, body: JSON.stringify(body) });
const stored = { id: 'n', userId: 'u1', guestId: null, title: 'T', content: 'C', tags: '[]', isArchived: true, isDraft: false };

describe('notes API supports autosave', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.note.create.mockImplementation(async ({ data }) => ({ ...stored, ...data }));
    db.note.update.mockImplementation(async ({ data }) => ({ ...stored, ...data }));
    db.note.findUnique.mockResolvedValue(stored);
  });

  it('creates a note that has no title yet, but not a completely empty one', async () => {
    expect((await POST(request('POST', { title: '', content: 'a thought' }))).status).toBe(200);
    expect((await POST(request('POST', { title: ' ', content: '' }))).status).toBe(400);
  });

  it('keeps the archived and draft status when an edit leaves them out', async () => {
    const response = await PUT(request('PUT', { title: '', content: 'edited', tags: [] }), { params: Promise.resolve({ id: 'n' }) });
    expect(response.status).toBe(200);
    expect(db.note.update.mock.calls[0][0].data).toMatchObject({ title: '', content: 'edited', isArchived: true, isDraft: false });
  });
});
