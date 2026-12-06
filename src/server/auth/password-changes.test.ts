import { createHash } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '@/test/database';

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (jar.get(name) ? { name, value: jar.get(name) } : undefined),
    has: (name: string) => Boolean(jar.get(name)),
    set: (name: string, value: string) => { jar.set(name, value); },
  }),
}));
const notices = vi.hoisted(() => [] as { email: string; reason: string }[]);
vi.mock('@/lib/email', () => ({
  sendPasswordResetEmail: async () => ({ success: true }),
  sendEmailVerificationCode: async () => ({ success: true }),
  sendPasswordChangedEmail: async (email: string, details: { reason: string }) => {
    notices.push({ email, reason: details.reason });
    return { success: true };
  },
}));

let removeDatabase: () => void;
let db: typeof import('@/lib/db')['db'];
let account: typeof import('@/app/api/account/route');
let password: typeof import('@/app/api/account/password/route');
let confirmReset: typeof import('@/app/api/account/password-reset/confirm/route');

beforeAll(async () => {
  removeDatabase = await createTestDatabase();
  ({ db } = await import('@/lib/db'));
  account = await import('@/app/api/account/route');
  password = await import('@/app/api/account/password/route');
  confirmReset = await import('@/app/api/account/password-reset/confirm/route');
});
afterAll(async () => {
  await db.$disconnect();
  removeDatabase();
});
beforeEach(async () => {
  jar.clear();
  notices.length = 0;
  (await import('@/lib/rate-limit')).clearMemoryRateLimits();
  await db.note.deleteMany();
  await db.authSession.deleteMany();
  await db.user.deleteMany();
});

const send = (method: string, body: object) =>
  new Request('http://localhost/api', { method, body: JSON.stringify(body), headers: { 'x-forwarded-for': '203.0.113.1' } });
const errorOf = async (response: Response) => (await response.json()).error;
const resetCode = async (email: string, code: string) => {
  const user = await db.user.findUniqueOrThrow({ where: { email } });
  await db.passwordResetToken.create({ data: {
    email, userId: user.id, token: createHash('sha256').update(code).digest('hex'), expiresAt: new Date(Date.now() + 60_000),
  } });
};

describe('the password policy on every route that sets a password', () => {
  const tooShort = 'seven77';
  const tooLong = 'é'.repeat(37); // 37 characters, 74 bytes: bcrypt would ignore the last two

  it('applies to sign-up', async () => {
    const short = await account.POST(send('POST', { email: 'a@example.com', password: tooShort }));
    expect(short.status).toBe(400);
    expect(await errorOf(short)).toBe('Password must be at least 8 characters.');
    expect((await account.POST(send('POST', { email: 'a@example.com', password: tooLong }))).status).toBe(400);
    expect(await db.user.count()).toBe(0);
    expect((await account.POST(send('POST', { email: 'a@example.com', password: 'eight888' }))).status).toBe(200);
  });

  it('applies to changing and resetting a password', async () => {
    await account.POST(send('POST', { email: 'a@example.com', password: 'original-1' }));
    for (const newPassword of [tooShort, tooLong]) {
      expect((await password.PUT(send('PUT', { currentPassword: 'original-1', newPassword }))).status).toBe(400);
    }
    await resetCode('a@example.com', '111111');
    for (const newPassword of [tooShort, tooLong]) {
      expect((await confirmReset.POST(send('POST', { email: 'a@example.com', code: '111111', newPassword }))).status).toBe(400);
    }
    expect(notices).toEqual([]);
  });
});

describe('the owner is told when their password changes', () => {
  it('after a change from a signed-in device', async () => {
    await account.POST(send('POST', { email: 'a@example.com', password: 'original-1' }));
    expect((await password.PUT(send('PUT', { currentPassword: 'wrong-pass', newPassword: 'changed-1' }))).status).toBe(400);
    expect(notices).toEqual([]);
    expect((await password.PUT(send('PUT', { currentPassword: 'original-1', newPassword: 'changed-1' }))).status).toBe(200);
    expect(notices).toEqual([{ email: 'a@example.com', reason: 'changed' }]);
  });

  it('after a reset with an emailed code', async () => {
    await account.POST(send('POST', { email: 'a@example.com', password: 'original-1' }));
    await resetCode('a@example.com', '222222');
    expect((await confirmReset.POST(send('POST', { email: 'a@example.com', code: '222222', newPassword: 'reset-pass-1' }))).status).toBe(200);
    expect(notices).toEqual([{ email: 'a@example.com', reason: 'reset' }]);
  });
});
