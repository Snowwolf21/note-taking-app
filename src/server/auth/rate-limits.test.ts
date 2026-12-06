import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '@/test/database';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined, has: () => false, set: () => undefined }) }));
vi.mock('@/lib/email', () => ({
  sendPasswordResetEmail: async () => ({ success: true }),
  sendEmailVerificationCode: async () => ({ success: true }),
  sendPasswordChangedEmail: async () => ({ success: true }),
}));

let removeDatabase: () => void;
let db: typeof import('@/lib/db')['db'];
let login: typeof import('@/app/api/auth/session/route')['POST'];
let requestReset: typeof import('@/app/api/account/password-reset/route')['POST'];
let hashPassword: typeof import('@/lib/auth')['hashPassword'];

beforeAll(async () => {
  removeDatabase = await createTestDatabase();
  ({ db } = await import('@/lib/db'));
  ({ POST: login } = await import('@/app/api/auth/session/route'));
  ({ POST: requestReset } = await import('@/app/api/account/password-reset/route'));
  ({ hashPassword } = await import('@/lib/auth'));
  await db.user.create({ data: { email: 'me@example.com', passwordHash: await hashPassword('right-password') } });
}, 30_000);
afterAll(async () => {
  await db.$disconnect();
  removeDatabase();
});

let n = 0;
/** Every request claims a different address, as an attacker rotating headers would. */
const post = (handler: (req: Request) => Promise<Response>, body: object, forwardedFor = `198.51.${++n % 250}.${n % 200}`) =>
  handler(new Request('http://localhost/api', { method: 'POST', body: JSON.stringify(body), headers: { 'x-forwarded-for': forwardedFor } }));
const uniqueEmail = () => `user-${++n}@example.com`;

beforeEach(async () => {
  vi.stubEnv('TRUSTED_PROXY_HOPS', '1');
  (await import('@/lib/rate-limit')).clearMemoryRateLimits();
});

describe('the per-IP limit', () => {
  it('cannot be dodged by adding addresses in front of the one the proxy appended', async () => {
    const statuses = [];
    for (let attempt = 0; attempt < 11; attempt++) {
      statuses.push((await post(requestReset, { email: uniqueEmail() }, `10.9.${attempt}.1, 203.0.113.50`)).status);
    }
    expect(statuses.slice(0, 10).every((status) => status === 200)).toBe(true);
    expect(statuses[10]).toBe(429);
  });

  it('cannot be dodged by sending X-Real-IP', async () => {
    const statuses = [];
    for (let attempt = 0; attempt < 11; attempt++) {
      const req = new Request('http://localhost/api', {
        method: 'POST',
        body: JSON.stringify({ email: uniqueEmail() }),
        headers: { 'x-forwarded-for': '203.0.113.51', 'x-real-ip': `10.8.${attempt}.1` },
      });
      statuses.push((await requestReset(req)).status);
    }
    expect(statuses[10]).toBe(429);
  });

  it('is shared by every client when no trusted proxy is configured', async () => {
    vi.stubEnv('TRUSTED_PROXY_HOPS', '');
    const statuses = [];
    for (let attempt = 0; attempt < 11; attempt++) statuses.push((await post(requestReset, { email: uniqueEmail() })).status);
    expect(statuses[10]).toBe(429);
  });
});

describe('the per-email limits, whatever addresses the requests come from', () => {
  it('pause sign-in to an email after 10 wrong passwords, even with the right one', { timeout: 60_000 }, async () => {
    for (let attempt = 0; attempt < 10; attempt++) {
      expect((await post(login, { email: 'me@example.com', password: `guess-${attempt}` })).status).toBe(401);
    }
    const blocked = await post(login, { email: 'Me@Example.com', password: 'right-password' });
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get('Retry-After')).toBe('900');
  });

  it('do not count successful sign-ins', { timeout: 60_000 }, async () => {
    await db.user.create({ data: { email: 'busy@example.com', passwordHash: await hashPassword('right-password') } });
    for (let attempt = 0; attempt < 12; attempt++) {
      expect((await post(login, { email: 'busy@example.com', password: 'right-password' })).status).toBe(200);
    }
  });

  it('answer the same for an email with no account', { timeout: 60_000 }, async () => {
    for (let attempt = 0; attempt < 10; attempt++) await post(login, { email: 'nobody@example.com', password: 'guess' });
    expect((await post(login, { email: 'nobody@example.com', password: 'guess' })).status).toBe(429);
  });

  it('allow 3 reset codes per email in 15 minutes', async () => {
    for (let attempt = 0; attempt < 3; attempt++) expect((await post(requestReset, { email: 'me@example.com' })).status).toBe(200);
    expect((await post(requestReset, { email: 'me@example.com' })).status).toBe(429);
    expect((await post(requestReset, { email: 'nobody-else@example.com' })).status).toBe(200);
  });
});
