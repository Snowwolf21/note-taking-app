import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '@/test/database';
import { clearMemoryRateLimits } from '@/lib/rate-limit';
import { PUBLISH_LIMITS } from '@/lib/social-limits';

const session = vi.hoisted(() => ({ user: null as { id: string; email: string } | null }));
vi.mock('@/lib/auth', async (original) => ({ ...(await original<object>()), getCurrentUser: async () => session.user }));

let removeDatabase: () => void;
let db: typeof import('@/lib/db')['db'];
let publish: typeof import('@/app/api/social/publish/route');
let encryptAccessToken: typeof import('@/lib/linkedin')['encryptAccessToken'];
let posted: string[];
let userId: string;
let noteId: string;
let accountIds: string[];

beforeAll(async () => {
  vi.stubEnv('SOCIAL_TOKEN_ENCRYPTION_KEY', 'a'.repeat(64));
  removeDatabase = await createTestDatabase();
  ({ db } = await import('@/lib/db'));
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
  posted = [];
  vi.stubEnv('APP_URL', 'https://notes.example.com');
  vi.stubGlobal('fetch', async (url: string) => {
    posted.push(String(url));
    return new Response(JSON.stringify({ data: { id: `p${posted.length}` }, id: `p${posted.length}` }), { status: 200 });
  });
  vi.spyOn(console, 'info').mockImplementation(() => undefined);
  await db.usageEvent.deleteMany();
  await db.socialPost.deleteMany();
  await db.socialAccount.deleteMany();
  await db.note.deleteMany();
  await db.user.deleteMany();
  const user = await db.user.create({ data: { email: 'me@example.com', passwordHash: 'x' } });
  userId = user.id;
  session.user = { id: user.id, email: user.email };
  noteId = (await db.note.create({ data: { title: 'Hello', content: 'world', userId } })).id;
  accountIds = [];
  for (let i = 0; i < 5; i++) {
    accountIds.push((await db.socialAccount.create({ data: {
      userId, provider: 'X', accountType: 'PERSON', externalId: `x-${i}`, displayName: `x-${i}`, accessTokenEncrypted: encryptAccessToken('token'),
    } })).id);
  }
});

const publishTo = (count: number, requestId = randomUUID()) => publish.POST(new Request('https://notes.example.com/api/social/publish', {
  method: 'POST',
  headers: { origin: 'https://notes.example.com', 'content-type': 'application/json' },
  body: JSON.stringify({ noteId, accountIds: accountIds.slice(0, count), requestId }),
}));
/** Posts already made today (or `hoursAgo`), as rows the cap counts. */
const earlierPosts = (count: number, hoursAgo = 1) => db.socialPost.createMany({ data: Array.from({ length: count }, (_, i) => ({
  userId, noteId, accountId: accountIds[0], requestId: randomUUID(), status: 'PUBLISHED', createdAt: new Date(Date.now() - hoursAgo * 3_600_000 - i),
})) });

describe('publishing', () => {
  it(`allows ${PUBLISH_LIMITS.perMinute.limit} requests a minute`, async () => {
    for (let i = 0; i < PUBLISH_LIMITS.perMinute.limit; i++) expect((await publishTo(1)).status).toBe(200);
    const refused = await publishTo(1);
    expect(refused.status).toBe(429);
    expect(refused.headers.get('Retry-After')).toBe('60');
  });

  it(`allows ${PUBLISH_LIMITS.perHour.limit} requests an hour, however they are spaced`, async () => {
    let clock = Date.now();
    vi.spyOn(Date, 'now').mockImplementation(() => clock);
    for (let i = 0; i < PUBLISH_LIMITS.perHour.limit; i++) {
      clock += 61_000;
      expect((await publishTo(1)).status).toBe(200);
    }
    clock += 61_000;
    const sentBefore = posted.length;
    const refused = await publishTo(1);
    expect(refused.status).toBe(429);
    expect(refused.headers.get('Retry-After')).toBe('3600');
    expect((await refused.json()).error).toContain('an hour');
    expect(posted).toHaveLength(sentBefore);
  });

  it(`stops at ${PUBLISH_LIMITS.postsPerDay} posts a day, counting every account, before anything is sent or recorded`, async () => {
    await earlierPosts(PUBLISH_LIMITS.postsPerDay - 2);
    const refused = await publishTo(3);
    expect(refused.status).toBe(429);
    expect((await refused.json()).error).toContain('2 left today');
    expect(posted).toEqual([]);
    expect(await db.socialPost.count()).toBe(PUBLISH_LIMITS.postsPerDay - 2);
    expect((await publishTo(2)).status).toBe(200);
    expect(posted).toHaveLength(2);
  });

  it('does not count posts from more than a day ago', async () => {
    await earlierPosts(PUBLISH_LIMITS.postsPerDay, 25);
    expect((await publishTo(5)).status).toBe(200);
  });

  it('lets a repeated request report what happened before, even at the cap', async () => {
    const requestId = randomUUID();
    expect((await publishTo(3, requestId)).status).toBe(200);
    await earlierPosts(PUBLISH_LIMITS.postsPerDay - 3);
    const replay = await publishTo(3, requestId);
    expect(replay.status).toBe(200);
    expect((await replay.json()).results.every((r: { message: string }) => r.message === 'Already published for this request.')).toBe(true);
    expect(posted).toHaveLength(3);
  });
});
