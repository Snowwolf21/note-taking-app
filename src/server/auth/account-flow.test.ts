import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { createTestDatabase } from '@/test/database';

/** One browser's cookies; an empty value is how the app clears one. */
const jar = vi.hoisted(() => new Map<string, string>());
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (jar.get(name) ? { name, value: jar.get(name) } : undefined),
    has: (name: string) => Boolean(jar.get(name)),
    set: (name: string, value: string) => { jar.set(name, value); },
  }),
}));
vi.mock('@/lib/email', () => ({
  sendPasswordResetEmail: async () => ({ success: true }),
  sendEmailVerificationCode: async () => ({ success: true }),
  sendPasswordChangedEmail: async () => ({ success: true }),
}));

let removeDatabase: () => void;
let db: typeof import('@/lib/db')['db'];
let session: typeof import('@/app/api/auth/session/route');
let account: typeof import('@/app/api/account/route');
let settings: typeof import('@/app/api/account/settings/route');
let password: typeof import('@/app/api/account/password/route');
let reset: typeof import('@/app/api/account/password-reset/route');
let confirmReset: typeof import('@/app/api/account/password-reset/confirm/route');
let activity: typeof import('@/app/api/auth/session/activity/route');

beforeAll(async () => {
  removeDatabase = await createTestDatabase();
  ({ db } = await import('@/lib/db'));
  session = await import('@/app/api/auth/session/route');
  account = await import('@/app/api/account/route');
  settings = await import('@/app/api/account/settings/route');
  password = await import('@/app/api/account/password/route');
  reset = await import('@/app/api/account/password-reset/route');
  confirmReset = await import('@/app/api/account/password-reset/confirm/route');
  activity = await import('@/app/api/auth/session/activity/route');
});
afterAll(async () => {
  await db.$disconnect();
  removeDatabase();
});
beforeEach(async () => {
  jar.clear();
  await db.note.deleteMany();
  await db.authSession.deleteMany();
  await db.user.deleteMany();
});

const send = (method: string, body?: object) =>
  new Request('http://localhost/api', { method, body: body && JSON.stringify(body), headers: { 'x-forwarded-for': `10.0.0.${Math.floor(Math.random() * 250)}` } });
const currentUser = async () => (await (await session.GET(send('GET'))).json()).user;

describe('the account and session routes', () => {
  it('create an account, sign out and sign back in', async () => {
    const created = await account.POST(send('POST', { email: 'Me@Example.com', password: 'secret123', name: 'Me' }));
    expect(created.status).toBe(200);
    expect(await currentUser()).toMatchObject({ email: 'me@example.com', name: 'Me' });
    expect(await db.note.count()).toBeGreaterThan(0); // demo notes

    expect((await session.DELETE(send('DELETE'))).status).toBe(200);
    expect(await currentUser()).toBeNull();
    expect((await activity.POST(send('POST'))).status).toBe(401);

    expect((await session.POST(send('POST', { email: 'me@example.com', password: 'wrong' }))).status).toBe(401);
    const signedIn = await session.POST(send('POST', { email: 'me@example.com', password: 'secret123' }));
    expect(signedIn.status).toBe(200);
    expect((await signedIn.json()).user).not.toHaveProperty('passwordHash');
    expect((await activity.POST(send('POST'))).status).toBe(200);
  });

  it('refuse a second account for the same email with 409 Conflict', async () => {
    await account.POST(send('POST', { email: 'me@example.com', password: 'secret123' }));
    const again = await account.POST(send('POST', { email: 'ME@example.com', password: 'other-pass' }));
    expect(again.status).toBe(409);
    expect((await again.json()).error).toBe('An account with this email already exists.');
    expect(await db.user.count()).toBe(1);
  });

  it('move guest notes into a new account instead of adding demo notes', async () => {
    jar.set('guest_token', 'guest_abc');
    await db.note.create({ data: { title: 'Mine', content: '', guestId: 'guest_abc' } });
    await account.POST(send('POST', { email: 'g@example.com', password: 'secret123' }));
    const notes = await db.note.findMany();
    expect(notes).toEqual([expect.objectContaining({ title: 'Mine', guestId: null, userId: expect.any(String) })]);
  });

  it('save settings and change the password', async () => {
    await account.POST(send('POST', { email: 'me@example.com', password: 'secret123' }));
    const saved = await settings.PATCH(send('PATCH', { fontTheme: 'serif' }));
    expect(await saved.json()).toEqual({ success: true, colorTheme: 'sepia', fontTheme: 'serif' });

    expect((await password.PUT(send('PUT', { currentPassword: 'nope', newPassword: 'newsecret' }))).status).toBe(400);
    expect((await password.PUT(send('PUT', { currentPassword: 'secret123', newPassword: 'newsecret' }))).status).toBe(200);
    await session.DELETE(send('DELETE'));
    expect((await session.POST(send('POST', { email: 'me@example.com', password: 'newsecret' }))).status).toBe(200);
  });

  it('reset a forgotten password with the emailed code', async () => {
    await account.POST(send('POST', { email: 'me@example.com', password: 'secret123' }));
    await session.DELETE(send('DELETE'));
    expect((await reset.POST(send('POST', { email: 'nobody@example.com' }))).status).toBe(200);
    expect((await reset.POST(send('POST', { email: 'me@example.com' }))).status).toBe(200);

    // The code is only stored hashed, so put a known one in its place.
    await db.passwordResetToken.updateMany({ data: { token: createHash('sha256').update('123456').digest('hex') } });
    expect((await confirmReset.POST(send('POST', { email: 'me@example.com', code: '654321', newPassword: 'reset-pass' }))).status).toBe(400);
    expect((await confirmReset.POST(send('POST', { email: 'me@example.com', code: '123456', newPassword: 'reset-pass' }))).status).toBe(200);
    expect((await session.POST(send('POST', { email: 'me@example.com', password: 'reset-pass' }))).status).toBe(200);
  });
});
