import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '@/test/database';
import { clearMemoryRateLimits } from '@/lib/rate-limit';
import { formatUsageReport, summarizeUsage, unitPrices, type UsageRow } from './report';

const session = vi.hoisted(() => ({ user: null as { id: string; email: string } | null }));
vi.mock('@/lib/auth', async (original) => ({ ...(await original<object>()), getCurrentUser: async () => session.user }));

let removeDatabase: () => void;
let db: typeof import('@/lib/db')['db'];
let email: typeof import('@/lib/email');
let publish: typeof import('@/app/api/social/publish/route');
let encryptAccessToken: typeof import('@/lib/linkedin')['encryptAccessToken'];
let provider: { calls: string[]; status: number };

beforeAll(async () => {
  vi.stubEnv('SOCIAL_TOKEN_ENCRYPTION_KEY', 'a'.repeat(64));
  removeDatabase = await createTestDatabase();
  ({ db } = await import('@/lib/db'));
  email = await import('@/lib/email');
  publish = await import('@/app/api/social/publish/route');
  ({ encryptAccessToken } = await import('@/lib/linkedin'));
});
afterAll(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await db.$disconnect();
  removeDatabase();
});
beforeEach(async () => {
  vi.restoreAllMocks();
  clearMemoryRateLimits();
  session.user = null;
  provider = { calls: [], status: 200 };
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('RESEND_API_KEY', 're_test');
  vi.stubEnv('APP_URL', 'https://notes.example.com');
  vi.stubGlobal('fetch', async (url: string) => {
    provider.calls.push(String(url));
    return new Response(JSON.stringify({ id: `post-${provider.calls.length}`, data: { id: 'x1' } }), { status: provider.status });
  });
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  await db.usageEvent.deleteMany();
  await db.socialPost.deleteMany();
  await db.socialAccount.deleteMany();
  await db.note.deleteMany();
  await db.user.deleteMany();
});

const events = () => db.usageEvent.findMany({ orderBy: { createdAt: 'asc' }, select: { provider: true, feature: true, userId: true, units: true, ok: true } });

describe('every email that reaches the provider', () => {
  it('is recorded with what it was for, and whether it went', async () => {
    await email.sendEmailVerificationCode('a@example.com', '1');
    await email.sendPasswordResetEmail('b@example.com', '1');
    provider.status = 500;
    await email.sendPasswordChangedEmail('c@example.com', { reason: 'changed', at: new Date() });
    expect(await events()).toEqual([
      { provider: 'resend', feature: 'verification', userId: null, units: 1, ok: true },
      { provider: 'resend', feature: 'password-reset', userId: null, units: 1, ok: true },
      { provider: 'resend', feature: 'security-notice', userId: null, units: 1, ok: false },
    ]);
  });

  it('and only those: an email refused by the limits, or printed in development, costs nothing and is not recorded', async () => {
    vi.stubEnv('EMAIL_DAILY_BUDGET', '1');
    await email.sendEmailVerificationCode('a@example.com', '1');
    await email.sendEmailVerificationCode('b@example.com', '1'); // over budget
    vi.stubEnv('NODE_ENV', 'development');
    vi.stubEnv('EMAIL_DAILY_BUDGET', '100');
    await email.sendEmailVerificationCode('c@example.com', '1');
    expect(await events()).toHaveLength(1);
    expect(provider.calls).toHaveLength(1);
  });

  it('goes out even when it cannot be recorded', async () => {
    vi.spyOn(db.usageEvent, 'create').mockRejectedValue(new Error('database unavailable'));
    expect((await email.sendEmailVerificationCode('a@example.com', '1')).success).toBe(true);
    expect(vi.mocked(console.error).mock.calls.flat().join(' ')).toContain('Could not record a paid call');
  });
});

describe('every post to a social network', () => {
  it('is recorded per account, with its user and outcome', async () => {
    const user = await db.user.create({ data: { email: 'me@example.com', passwordHash: 'x' } });
    session.user = { id: user.id, email: user.email };
    const note = await db.note.create({ data: { title: 'Hello', content: 'world', userId: user.id } });
    const account = (provider: string, externalId: string) => db.socialAccount.create({ data: {
      userId: user.id, provider, accountType: 'PERSON', externalId, displayName: externalId, accessTokenEncrypted: encryptAccessToken('token'),
    } });
    vi.stubEnv('LINKEDIN_VERSION', '202601');
    const accounts = [await account('X', 'x-1'), await account('LINKEDIN', 'li-1'), await account('X', 'x-2')];
    const response = await publish.POST(new Request('https://notes.example.com/api/social/publish', {
      method: 'POST',
      headers: { origin: 'https://notes.example.com', 'content-type': 'application/json' },
      body: JSON.stringify({ noteId: note.id, accountIds: accounts.map(a => a.id), requestId: randomUUID() }),
    }));
    expect(response.status).toBe(200);
    const recorded = (await events()).sort((a, b) => a.provider.localeCompare(b.provider));
    expect(recorded).toEqual([
      { provider: 'linkedin', feature: 'publish', userId: user.id, units: 1, ok: true },
      { provider: 'x', feature: 'publish', userId: user.id, units: 1, ok: true },
      { provider: 'x', feature: 'publish', userId: user.id, units: 1, ok: true },
    ]);
  });

  it('is not recorded when the app stops it before it reaches the network', async () => {
    const user = await db.user.create({ data: { email: 'me@example.com', passwordHash: 'x' } });
    session.user = { id: user.id, email: user.email };
    const note = await db.note.create({ data: { title: 'Hello', content: 'x'.repeat(400), userId: user.id } });
    const account = await db.socialAccount.create({ data: {
      userId: user.id, provider: 'X', accountType: 'PERSON', externalId: 'x-1', displayName: 'x', accessTokenEncrypted: encryptAccessToken('token'),
    } });
    const response = await publish.POST(new Request('https://notes.example.com/api/social/publish', {
      method: 'POST',
      headers: { origin: 'https://notes.example.com', 'content-type': 'application/json' },
      body: JSON.stringify({ noteId: note.id, accountIds: [account.id], requestId: randomUUID() }),
    }));
    expect((await response.json()).results[0].status).toBe('FAILED'); // too long for X
    expect(provider.calls).toEqual([]);
    expect(await events()).toEqual([]);
  });
});

describe('the usage report', () => {
  const rows: UsageRow[] = [
    ...Array.from({ length: 90 }, (_, i) => ({ provider: 'resend', feature: 'verification', userId: null, units: 1, ok: i < 80 })),
    ...Array.from({ length: 30 }, (_, i) => ({ provider: 'x', feature: 'publish', userId: `u${i % 3}`, units: 1, ok: true })),
  ];

  it('bills only calls that succeeded, and spreads the cost over accounts and a 30-day month', () => {
    const summary = summarizeUsage(rows, { days: 15, accounts: 40, prices: { resend: 0.001, x: 0.01 } });
    const resend = summary.lines.find(l => l.provider === 'resend')!;
    expect(resend).toMatchObject({ calls: 90, failed: 10, units: 80, users: 0 });
    expect(resend.cost).toBeCloseTo(0.08);
    const x = summary.lines.find(l => l.provider === 'x')!;
    expect(x).toMatchObject({ calls: 30, units: 30, users: 3 });
    expect(x.cost).toBeCloseTo(0.3);
    expect(x.costPerAccountPerMonth).toBeCloseTo((0.3 / 40) * 2);
    expect(summary.total).toBeCloseTo(0.38);
    expect(summary.lines[0].provider).toBe('x'); // most expensive first
    expect(summary.missingPrices).toEqual([]);
  });

  it('counts a provider without a price, and says which price to set rather than guessing', () => {
    const summary = summarizeUsage(rows, { days: 30, accounts: 10, prices: { resend: 0.001 } });
    expect(summary.lines.find(l => l.provider === 'x')!.cost).toBeNull();
    expect(summary.missingPrices).toEqual(['x']);
    expect(formatUsageReport(summary)).toContain('Set USAGE_PRICE_X');
  });

  it('reads prices from USAGE_PRICE_* settings, ignoring ones that are not prices', () => {
    expect(unitPrices({ USAGE_PRICE_RESEND: '0.0004', USAGE_PRICE_X: 'cheap', USAGE_PRICE_LINKEDIN: '', USAGE_PRICE_THREADS: '-1', OTHER: '5' })).toEqual({ resend: 0.0004 });
  });

  it('says plainly when there is nothing to report', () => {
    expect(formatUsageReport(summarizeUsage([], { days: 30, accounts: 0, prices: {} }))).toBe('No paid calls in the last 30 days.');
  });
});
