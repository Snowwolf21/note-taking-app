import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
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
/** The emails the app sent, newest last. */
const mail = vi.hoisted(() => ({
  codes: [] as { email: string; code: string }[],
  passwordNotices: [] as { email: string; reason: string; provider?: string }[],
}));
vi.mock('@/lib/email', () => ({
  sendPasswordResetEmail: async () => ({ success: true }),
  sendEmailVerificationCode: async (email: string, code: string) => { mail.codes.push({ email, code }); return { success: true }; },
  sendPasswordChangedEmail: async (email: string, details: { reason: string; provider?: string }) => {
    mail.passwordNotices.push({ email, ...details });
    return { success: true };
  },
}));

let removeDatabase: () => void;
let db: typeof import('@/lib/db')['db'];
let session: typeof import('@/app/api/auth/session/route');
let account: typeof import('@/app/api/account/route');
let sendCode: typeof import('@/app/api/account/email-verification/route');
let confirmCode: typeof import('@/app/api/account/email-verification/confirm/route');
let reset: typeof import('@/app/api/account/password-reset/confirm/route');
let signInWithProviderIdentity: typeof import('@/lib/auth-oauth')['signInWithProviderIdentity'];
let createAuthSession: typeof import('@/lib/auth')['createAuthSession'];

beforeAll(async () => {
  removeDatabase = await createTestDatabase();
  ({ db } = await import('@/lib/db'));
  session = await import('@/app/api/auth/session/route');
  account = await import('@/app/api/account/route');
  sendCode = await import('@/app/api/account/email-verification/route');
  confirmCode = await import('@/app/api/account/email-verification/confirm/route');
  reset = await import('@/app/api/account/password-reset/confirm/route');
  ({ signInWithProviderIdentity } = await import('@/lib/auth-oauth'));
  ({ createAuthSession } = await import('@/lib/auth'));
});
afterAll(async () => {
  await db.$disconnect();
  removeDatabase();
});
beforeEach(async () => {
  jar.clear();
  mail.codes.length = 0;
  mail.passwordNotices.length = 0;
  await db.note.deleteMany();
  await db.authSession.deleteMany();
  await db.oAuthIdentity.deleteMany();
  await db.user.deleteMany();
});

let ip = 0;
const send = (body?: object) =>
  new Request('http://localhost/api', { method: 'POST', body: body && JSON.stringify(body), headers: { 'x-forwarded-for': `10.3.${++ip % 250}.1` } });
const currentUser = async () => (await (await session.GET(new Request('http://localhost/api'))).json()).user;
const register = (email: string) => account.POST(send({ email, password: 'secret-123' }));

describe('email verification', () => {
  it('starts unverified, sends a code on sign-up, and the code verifies the email once', async () => {
    const created = await (await register('me@example.com')).json();
    expect(created.user.emailVerified).toBe(false);
    expect(mail.codes).toHaveLength(1);
    expect(mail.codes[0].email).toBe('me@example.com');

    const wrong = mail.codes[0].code === '111111' ? '222222' : '111111';
    expect((await confirmCode.POST(send({ code: wrong }))).status).toBe(400);
    const confirmed = await confirmCode.POST(send({ code: mail.codes[0].code }));
    expect(confirmed.status).toBe(200);
    expect((await confirmed.json()).user.emailVerified).toBe(true);
    expect((await currentUser()).emailVerified).toBe(true);
    expect(await db.emailVerificationCode.count()).toBe(0);
  });

  it('accepts only the newest code, and refuses an expired one', async () => {
    await register('me@example.com');
    expect((await sendCode.POST(send())).status).toBe(200);
    const [first, second] = mail.codes;
    if (first.code !== second.code) expect((await confirmCode.POST(send({ code: first.code }))).status).toBe(400);

    await db.emailVerificationCode.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await confirmCode.POST(send({ code: second.code }))).status).toBe(400);
    expect((await currentUser()).emailVerified).toBe(false);
  });

  it('needs a signed-in user', async () => {
    expect((await sendCode.POST(send())).status).toBe(401);
    expect((await confirmCode.POST(send({ code: '123456' }))).status).toBe(401);
  });

  it('limits guesses to 5 per account in 10 minutes, whatever the IP', async () => {
    await register('me@example.com');
    const wrong = mail.codes[0].code === '111111' ? '222222' : '111111';
    for (let attempt = 0; attempt < 5; attempt++) expect((await confirmCode.POST(send({ code: wrong }))).status).toBe(400);
    expect((await confirmCode.POST(send({ code: mail.codes[0].code }))).status).toBe(429);
  });

  it('limits new codes to 3 per account in 15 minutes', async () => {
    await register('me@example.com');
    for (let attempt = 0; attempt < 3; attempt++) expect((await sendCode.POST(send())).status).toBe(200);
    expect((await sendCode.POST(send())).status).toBe(429);
  });

  it('is granted by a completed password reset, since the reset code proves the owner gets the mail', async () => {
    const user = await db.user.create({ data: { email: 'me@example.com', passwordHash: 'x' } });
    const { createHash } = await import('node:crypto');
    await db.passwordResetToken.create({ data: {
      email: user.email, userId: user.id, token: createHash('sha256').update('424242').digest('hex'), expiresAt: new Date(Date.now() + 60_000),
    } });
    expect((await reset.POST(send({ email: user.email, code: '424242', newPassword: 'new-secret-1' }))).status).toBe(200);
    expect((await db.user.findUniqueOrThrow({ where: { id: user.id } })).emailVerifiedAt).not.toBeNull();
  });
});

describe('Google and LinkedIn sign-in for an email that already has an account', () => {
  const google = { provider: 'google' as const, subject: 'google-sub-1', email: 'Owner@Example.com', name: 'Owner' };

  it('takes over an unverified account: replaces the password, ends every session and tells the owner', async () => {
    // Someone registered the address without owning it, and is still signed in.
    await register('owner@example.com');
    const squatter = await db.user.findUniqueOrThrow({ where: { email: 'owner@example.com' } });
    await createAuthSession({ userId: squatter.id, email: squatter.email });
    expect(await db.authSession.count({ where: { userId: squatter.id } })).toBe(2);

    const user = await signInWithProviderIdentity(google);
    expect(user.id).toBe(squatter.id);
    const after = await db.user.findUniqueOrThrow({ where: { id: squatter.id } });
    expect(after.passwordHash).not.toBe(squatter.passwordHash);
    expect(after.emailVerifiedAt).not.toBeNull();
    expect(await db.authSession.count({ where: { userId: squatter.id } })).toBe(0);
    expect(await db.emailVerificationCode.count()).toBe(0);
    expect(mail.passwordNotices).toEqual([expect.objectContaining({ email: 'owner@example.com', reason: 'replaced-by-sign-in', provider: 'google' })]);

    // The old password no longer signs in.
    jar.clear();
    expect((await session.POST(send({ email: 'owner@example.com', password: 'secret-123' }))).status).toBe(401);
  });

  it('links to a verified account and leaves its password and sessions alone', async () => {
    await register('owner@example.com');
    await confirmCode.POST(send({ code: mail.codes[0].code }));
    const before = await db.user.findUniqueOrThrow({ where: { email: 'owner@example.com' } });

    const user = await signInWithProviderIdentity(google);
    expect(user.id).toBe(before.id);
    expect((await db.user.findUniqueOrThrow({ where: { id: before.id } })).passwordHash).toBe(before.passwordHash);
    expect(await db.authSession.count({ where: { userId: before.id } })).toBe(1);
    expect(mail.passwordNotices).toEqual([]);
    expect(await db.oAuthIdentity.count({ where: { userId: before.id } })).toBe(1);
  });

  it('creates a verified account for a new email, and returns the same one next time', async () => {
    const first = await signInWithProviderIdentity(google);
    expect(first.emailVerifiedAt).not.toBeNull();
    const again = await signInWithProviderIdentity({ ...google, email: 'changed@example.com' });
    expect(again.id).toBe(first.id);
    expect(await db.user.count()).toBe(1);
  });
});
