import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthUnavailableError } from '@/lib/auth-errors';

const { db, session } = vi.hoisted(() => {
  const note = { create: vi.fn(), update: vi.fn(), findUnique: vi.fn() };
  const user = { update: vi.fn() };
  return {
    db: { note, user, $transaction: (run: (tx: unknown) => unknown) => run({ note }) },
    session: { current: vi.fn() },
  };
});
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/auth', () => ({
  getCurrentUser: () => session.current(),
  getOrCreateGuestId: async () => 'guest_1',
}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined, has: () => true, set: () => undefined }) }));

import { POST as createNote } from '@/server/notes/collection';
import { PATCH, PUT } from '@/server/notes/item';
import { GET as getSession, POST as login } from './auth/session/route';
import { PATCH as updateSettings } from './account/settings/route';

const send = (url: string, method: string, body: string) =>
  new Request(`http://localhost${url}`, { method, body, headers: { 'Content-Type': 'application/json' } });
const params = { params: Promise.resolve({ id: 'n' }) };
const user = { id: 'u1', email: 'a@example.com', colorTheme: 'dark', fontTheme: 'sans' };

beforeEach(() => {
  vi.clearAllMocks();
  session.current.mockResolvedValue(user);
  // Like Prisma, a field left undefined keeps its stored value.
  db.user.update.mockImplementation(async ({ data }) => ({
    colorTheme: data.colorTheme ?? 'dark',
    fontTheme: data.fontTheme ?? 'sans',
  }));
});

describe('a request body that is not a JSON object is a 400, not a server error', () => {
  const broken = ['{"title": "unterminated', 'null', '[]', '"text"'];

  it.each(broken)('notes POST, PUT and PATCH reject %s', async (body) => {
    expect((await createNote(send('/api/notes', 'POST', body))).status).toBe(400);
    expect((await PUT(send('/api/notes/n', 'PUT', body), params)).status).toBe(400);
    expect((await PATCH(send('/api/notes/n', 'PATCH', body), params)).status).toBe(400);
    expect(db.note.create).not.toHaveBeenCalled();
    expect(db.note.update).not.toHaveBeenCalled();
  });

  it.each(broken)('the auth API rejects %s with a clear message', async (body) => {
    const response = await login(send('/api/auth/session', 'POST', body));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toMatch(/JSON/);
  });
});

describe('a session that cannot be checked is an outage, not a sign-out', () => {
  beforeEach(() => {
    session.current.mockRejectedValue(new AuthUnavailableError());
  });

  it('does not save a signed-in user\'s note as a guest note', async () => {
    const response = await createNote(send('/api/notes', 'POST', JSON.stringify({ content: 'mine' })));
    expect(response.status).toBe(503);
    expect(response.headers.get('Retry-After')).toBe('5');
    expect(db.note.create).not.toHaveBeenCalled();
  });

  it('does not report the user as signed out', async () => {
    const response = await getSession(new Request('http://localhost/api/auth/session'));
    expect(response.status).toBe(503);
    expect(await response.json()).not.toHaveProperty('user');
  });
});

describe('update-settings only saves valid settings for a signed-in user', () => {
  const settings = (body: object) => updateSettings(send('/api/account/settings', 'PATCH', JSON.stringify(body)));

  it('rejects a value that is not a theme instead of storing it', async () => {
    for (const body of [{ colorTheme: 'neon' }, { fontTheme: { $set: 'x' } }, {}]) {
      expect((await settings(body)).status).toBe(400);
    }
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it('refuses when no one is signed in', async () => {
    session.current.mockResolvedValue(null);
    const response = await settings({ colorTheme: 'sepia' });
    expect(response.status).toBe(401);
    expect(db.user.update).not.toHaveBeenCalled();
  });

  it('saves only the setting that was sent and returns what was stored', async () => {
    const response = await settings({ colorTheme: 'sepia' });
    expect(response.status).toBe(200);
    expect(db.user.update.mock.calls[0][0].data).toEqual({ colorTheme: 'sepia', fontTheme: undefined });
    expect(await response.json()).toEqual({ success: true, colorTheme: 'sepia', fontTheme: 'sans' });
  });
});
