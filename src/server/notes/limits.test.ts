import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '@/test/database';
import * as rateLimit from '@/lib/rate-limit';
import { clearMemoryRateLimits } from '@/lib/rate-limit';
import { GUEST_NOTE_CAP, NOTE_LIMITS } from './limits';

/** One visitor: signed in or a guest, with whatever cookies they choose to keep. */
const session = vi.hoisted(() => ({ user: null as { id: string } | null, guestId: 'guest_1', cookies: new Set<string>() }));
vi.mock('@/lib/auth', () => ({
  getCurrentUser: async () => session.user,
  getOrCreateGuestId: async () => session.guestId,
}));
vi.mock('next/headers', () => ({
  cookies: async () => ({ has: (name: string) => session.cookies.has(name), get: () => undefined, set: (name: string) => session.cookies.add(name) }),
}));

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
beforeEach(async () => {
  vi.restoreAllMocks();
  clearMemoryRateLimits();
  await db.socialPost.deleteMany();
  await db.note.deleteMany();
  await db.user.deleteMany();
  await db.user.create({ data: { id: 'u1', email: 'a@example.com', passwordHash: 'x' } });
  session.user = null;
  session.guestId = 'guest_1';
  session.cookies = new Set();
});

// vitest.setup.ts trusts one proxy, so the address is the last x-forwarded-for entry.
const from = (address: string) => ({ 'x-forwarded-for': address });
const create = (address = '203.0.113.1') =>
  list.POST(new Request('http://localhost/api/notes', { method: 'POST', headers: from(address), body: JSON.stringify({ title: 't', content: 'c' }) }));
const edit = (id: string, content: string, address = '203.0.113.1') =>
  single.PUT(new Request(`http://localhost/api/notes/${id}`, { method: 'PUT', headers: from(address), body: JSON.stringify({ content }) }), { params: Promise.resolve({ id }) });
const visit = (address: string) => list.GET(new Request('http://localhost/api/notes', { headers: from(address) }));
/** A script that throws its cookies away: every request is a new guest. */
let fresh = 0;
const newGuest = () => { session.user = null; session.guestId = `guest_script_${++fresh}`; session.cookies = new Set(); };

describe('note writes', () => {
  it('never slow down a minute of continuous typing (one autosave every 800 ms)', async () => {
    session.user = { id: 'u1' };
    await db.note.create({ data: { id: 'n', title: 't', content: '', userId: 'u1' } });
    for (let i = 0; i < 75; i++) expect((await edit('n', `draft ${i}`)).status).toBe(200);
  });

  it('are refused past the per-owner limit, with when to retry, and change nothing', async () => {
    session.user = { id: 'u1' };
    await db.note.create({ data: { id: 'n', title: 't', content: 'start', userId: 'u1' } });
    for (let i = 0; i < NOTE_LIMITS.writesPerOwner.limit; i++) await edit('n', `v${i}`, `198.51.100.${i % 200}`);
    const refused = await edit('n', 'one too many');
    expect(refused.status).toBe(429);
    expect(refused.headers.get('Retry-After')).toBe('60');
    expect((await refused.json()).error).toContain('wait a minute');
    expect((await db.note.findUniqueOrThrow({ where: { id: 'n' } })).content).not.toBe('one too many');
  });

  it('resume once the window has passed', async () => {
    session.user = { id: 'u1' };
    await db.note.create({ data: { id: 'n', title: 't', content: '', userId: 'u1' } });
    for (let i = 0; i < NOTE_LIMITS.writesPerOwner.limit; i++) await edit('n', `v${i}`, `198.51.100.${i % 200}`);
    expect((await edit('n', 'blocked')).status).toBe(429);
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + NOTE_LIMITS.writesPerOwner.windowMs + 1);
    expect((await edit('n', 'later')).status).toBe(200);
  });
});

describe('a guest script that drops its cookies', () => {
  it('cannot create more than the hourly limit of notes from one address', async () => {
    for (let i = 0; i < NOTE_LIMITS.guestCreatesPerAddress.limit; i++) {
      newGuest();
      expect((await create()).status).toBe(200);
    }
    newGuest();
    const refused = await create();
    expect(refused.status).toBe(429);
    expect(refused.headers.get('Retry-After')).toBe('3600');
    expect(await db.note.count()).toBe(NOTE_LIMITS.guestCreatesPerAddress.limit);
  });

  it('does not use up the allowance of another address, or of signed-in users there', async () => {
    for (let i = 0; i < NOTE_LIMITS.guestCreatesPerAddress.limit + 1; i++) { newGuest(); await create(); }
    newGuest();
    expect((await create('203.0.113.99')).status).toBe(200);
    session.user = { id: 'u1' };
    expect((await create()).status).toBe(200);
  });

  it('stops getting sample notes after the hourly limit, but still gets a working, empty notebook', async () => {
    for (let i = 0; i < NOTE_LIMITS.guestSeedsPerAddress.limit; i++) { newGuest(); await visit('203.0.113.7'); }
    const seeded = await db.note.count();
    expect(seeded).toBeGreaterThan(0);
    newGuest();
    const response = await visit('203.0.113.7');
    expect(response.status).toBe(200);
    expect((await response.json()).notes).toEqual([]);
    expect(await db.note.count()).toBe(seeded);
    newGuest();
    await visit('203.0.113.8');
    expect(await db.note.count()).toBeGreaterThan(seeded);
  });
});

describe('a guest notebook', () => {
  it(`holds up to ${GUEST_NOTE_CAP} notes, then asks the guest to create an account`, async () => {
    await db.note.createMany({ data: Array.from({ length: GUEST_NOTE_CAP }, (_, i) => ({ title: `n${i}`, content: '', guestId: 'guest_1' })) });
    const refused = await create();
    expect(refused.status).toBe(403);
    expect((await refused.json()).error).toContain('Create a free account');
  });

  it('is the only kind with a cap: an account keeps creating', async () => {
    session.user = { id: 'u1' };
    await db.note.createMany({ data: Array.from({ length: GUEST_NOTE_CAP }, (_, i) => ({ title: `n${i}`, content: '', userId: 'u1' })) });
    expect((await create()).status).toBe(200);
  });
});

describe('when the rate limit store is down', () => {
  it('still saves edits and new notes, and skips the sample notes', async () => {
    vi.spyOn(rateLimit, 'checkRateLimit').mockRejectedValue(new Error('Redis connection refused'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    session.user = { id: 'u1' };
    await db.note.create({ data: { id: 'n', title: 't', content: '', userId: 'u1' } });
    expect((await edit('n', 'still saved')).status).toBe(200);
    expect((await create()).status).toBe(200);
    newGuest();
    expect((await visit('203.0.113.9')).status).toBe(200);
    expect(await db.note.count({ where: { guestId: session.guestId } })).toBe(0);
  });
});
