import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '@/test/database';
import { clearMemoryRateLimits } from '@/lib/rate-limit';
import { EMAIL_LIMITS } from '@/lib/email-budget';

/**
 * The real mailer, in production mode, with the provider replaced by a counter: what reaches it is what would
 * be sent, and billed.
 */
const jar = vi.hoisted(() => new Map<string, string>());
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (jar.get(name) ? { name, value: jar.get(name) } : undefined),
    has: (name: string) => Boolean(jar.get(name)),
    set: (name: string, value: string) => { jar.set(name, value); },
  }),
}));

let removeDatabase: () => void;
let db: typeof import('@/lib/db')['db'];
let email: typeof import('@/lib/email');
let register: typeof import('@/app/api/account/route');
let forgot: typeof import('@/app/api/account/password-reset/route');
let resend: typeof import('@/app/api/account/email-verification/route');
let createAuthSession: typeof import('@/lib/auth')['createAuthSession'];
const provider = { sent: [] as string[] };

beforeAll(async () => {
  removeDatabase = await createTestDatabase();
  ({ db } = await import('@/lib/db'));
  email = await import('@/lib/email');
  register = await import('@/app/api/account/route');
  forgot = await import('@/app/api/account/password-reset/route');
  resend = await import('@/app/api/account/email-verification/route');
  ({ createAuthSession } = await import('@/lib/auth'));
});
afterAll(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await db.$disconnect();
  removeDatabase();
});
beforeEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  clearMemoryRateLimits();
  jar.clear();
  provider.sent = [];
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('RESEND_API_KEY', 're_test');
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    provider.sent.push(JSON.parse(String(init.body)).to[0]);
    return new Response('{"id":"1"}', { status: 200 });
  });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  await db.passwordResetToken.deleteMany();
  await db.emailVerificationCode.deleteMany();
  await db.note.deleteMany();
  await db.authSession.deleteMany();
  await db.user.deleteMany();
});

const post = (route: { POST: (req: Request) => Promise<Response> }, body: object, address = '203.0.113.1') =>
  route.POST(new Request('http://localhost/api', { method: 'POST', headers: { 'x-forwarded-for': address }, body: JSON.stringify(body) }));
const signUp = (n: number, address = '203.0.113.1') => post(register, { email: `person${n}@example.com`, password: 'a long password' }, address);

describe('the mailer', () => {
  it(`sends one address at most ${EMAIL_LIMITS.perRecipientPerDay} emails a day, and refused ones never reach the provider`, async () => {
    for (let i = 0; i < EMAIL_LIMITS.perRecipientPerDay; i++) expect((await email.sendPasswordResetEmail('victim@example.com', '123456')).success).toBe(true);
    const refused = await email.sendEmailVerificationCode('Victim@Example.com ', '123456');
    expect(refused).toMatchObject({ success: false, refused: 'recipient' });
    expect(provider.sent).toHaveLength(EMAIL_LIMITS.perRecipientPerDay);
  });

  it('always sends a password-change notice, whatever the limits', async () => {
    vi.stubEnv('EMAIL_DAILY_BUDGET', '1');
    await email.sendPasswordResetEmail('someone@example.com', '123456');
    for (let i = 0; i < EMAIL_LIMITS.perRecipientPerDay + 2; i++) await email.sendPasswordResetEmail('owner@example.com', '123456');
    expect((await email.sendPasswordChangedEmail('owner@example.com', { reason: 'changed', at: new Date() })).success).toBe(true);
    expect(provider.sent.at(-1)).toBe('owner@example.com');
  });

  it('stops for the day at the budget, and says so in the logs', async () => {
    vi.stubEnv('EMAIL_DAILY_BUDGET', '10');
    for (let i = 0; i < 10; i++) expect((await email.sendEmailVerificationCode(`p${i}@example.com`, '1')).success).toBe(true);
    const refused = await email.sendEmailVerificationCode('p10@example.com', '1');
    expect(refused).toMatchObject({ success: false, refused: 'budget' });
    expect(provider.sent).toHaveLength(10);
    expect(vi.mocked(console.error).mock.calls.flat().join(' ')).toContain('daily email budget is used up');
  });

  it('starts again the next day', async () => {
    vi.stubEnv('EMAIL_DAILY_BUDGET', '1');
    await email.sendEmailVerificationCode('a@example.com', '1');
    expect((await email.sendEmailVerificationCode('b@example.com', '1')).refused).toBe('budget');
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 24 * 60 * 60_000 + 1);
    expect((await email.sendEmailVerificationCode('b@example.com', '1')).success).toBe(true);
  });
});

describe('requests that send email', () => {
  it(`are limited to ${EMAIL_LIMITS.triggersPerAddressPerDay} a day from one network address, sign-ups and resets together`, async () => {
    // A minute apart, so the per-minute limits never come into it: this is about the day.
    let clock = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => clock);
    const minuteLater = () => { clock += 61_000; };
    const half = EMAIL_LIMITS.triggersPerAddressPerDay / 2;
    for (let i = 0; i < half; i++) { minuteLater(); expect((await signUp(i)).status).toBe(200); }
    for (let i = 0; i < half; i++) { minuteLater(); expect((await post(forgot, { email: `person${i}@example.com` })).status).toBe(200); }
    minuteLater();
    const refused = await signUp(999);
    expect(refused.status).toBe(429);
    expect(refused.headers.get('Retry-After')).toBe('86400');
    expect(await db.user.count({ where: { email: 'person999@example.com' } })).toBe(0);
    expect((await signUp(1000, '198.51.100.7')).status).toBe(200);
    // 21 sign-ups, each hashing a password for real: well under a second alone, but the full suite runs dozens
    // of files at once and the default 5 s timed out there.
  }, 30_000);

  it('answer a reset request the same way for a capped account and a missing one, so neither reveals the other', async () => {
    await signUp(1);
    // The sign-up's code was one; the rest of today's emails to this address go out directly.
    for (let i = 1; i < EMAIL_LIMITS.perRecipientPerDay; i++) await email.sendPasswordResetEmail('person1@example.com', '1');
    const sentBefore = provider.sent.length;
    const capped = await post(forgot, { email: 'person1@example.com' });
    const missing = await post(forgot, { email: 'nobody@example.com' });
    expect([capped.status, await capped.json()]).toEqual([missing.status, await missing.json()]);
    expect(provider.sent).toHaveLength(sentBefore);
  });

  it('answer every reset request alike once the budget is used up, before looking the address up', async () => {
    await signUp(1);
    vi.stubEnv('EMAIL_DAILY_BUDGET', '1'); // the sign-up's code used it
    const existing = await post(forgot, { email: 'person1@example.com' });
    const missing = await post(forgot, { email: 'nobody@example.com' });
    expect(existing.status).toBe(503);
    expect([existing.status, await existing.json()]).toEqual([missing.status, await missing.json()]);
  });

  it('tell someone asking for another code when their address has had enough for today, instead of claiming it was sent', async () => {
    const user = await db.user.create({ data: { email: 'me@example.com', passwordHash: 'x' } });
    const { accessToken } = await createAuthSession({ userId: user.id, email: user.email });
    jar.set('auth_token', accessToken);
    for (let i = 0; i < EMAIL_LIMITS.perRecipientPerDay; i++) await email.sendPasswordResetEmail('me@example.com', '1');
    const response = await resend.POST(new Request('http://localhost/api', { method: 'POST', headers: { 'x-forwarded-for': '203.0.113.1' } }));
    expect(response.status).toBe(429);
    expect((await response.json()).error).toContain('try again tomorrow');
  });

  it('still create the account when the verification email cannot go out', async () => {
    vi.stubEnv('EMAIL_DAILY_BUDGET', '1');
    await email.sendPasswordResetEmail('someone@example.com', '1');
    expect((await signUp(5)).status).toBe(200);
    expect(await db.user.count({ where: { email: 'person5@example.com' } })).toBe(1);
  });
});
