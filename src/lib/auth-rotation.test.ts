// Runs the real auth code against a real, temporary SQLite database: races cannot be shown with mocks.
import { AsyncLocalStorage } from 'node:async_hooks';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '@/test/database';
import { REFRESH_COOKIE_NAME, SESSION_IDLE_TIMEOUT_MS, TOKEN_COOKIE_NAME } from './session-constants';

type Jar = Map<string, string>;
const requests = new AsyncLocalStorage<{ jar: Jar; written: string[] }>();
vi.mock('next/headers', () => ({
  cookies: async () => {
    const { jar, written } = requests.getStore()!;
    return {
      get: (name: string) => (jar.get(name) ? { name, value: jar.get(name)! } : undefined),
      set: (name: string, value: string) => {
        written.push(name);
        jar.set(name, value);
      },
    };
  },
}));

let removeDatabase: () => void;
let auth: typeof import('./auth');
let db: typeof import('./db')['db'];

/** One HTTP request: it starts with its own copy of the browser's cookies. */
async function request<T>(browser: Jar, run: () => Promise<T>) {
  const context = { jar: new Map(browser), written: [] as string[] };
  const result = await requests.run(context, run);
  return { result, ...context };
}

beforeAll(async () => {
  removeDatabase = await createTestDatabase();
  ({ db } = await import('./db'));
  auth = await import('./auth');
});

afterAll(async () => {
  await db.$disconnect();
  removeDatabase();
});

describe('session refresh', () => {
  let browser: Jar;
  let sessionId: string;

  beforeEach(async () => {
    await db.user.deleteMany();
    await db.usedRefreshToken.deleteMany();
    const user = await db.user.create({ data: { email: 'a@example.com', passwordHash: 'secret-hash' } });
    const session = await auth.createAuthSession({ userId: user.id, email: user.email });
    sessionId = session.sessionId;
    // The access cookie has expired, so the browser only sends the refresh cookie.
    browser = new Map([[REFRESH_COOKIE_NAME, session.refreshToken]]);
  });

  const sessions = () => db.authSession.count();
  const age = (ms: number) => new Date(Date.now() - ms);

  it('keeps an active user signed in when the access token expires', async () => {
    const { result, jar } = await request(browser, auth.getCurrentUser);
    expect(result?.email).toBe('a@example.com');
    expect(jar.get(TOKEN_COOKIE_NAME)).toBeTruthy();
    expect(jar.get(REFRESH_COOKIE_NAME)).not.toBe(browser.get(REFRESH_COOKIE_NAME));
    expect((await request(jar, auth.getCurrentUser)).result?.email).toBe('a@example.com');
  });

  it('survives requests that arrive together after expiry', async () => {
    const responses = await Promise.all(Array.from({ length: 8 }, () => request(browser, auth.getCurrentUser)));
    expect(responses.map(({ result }) => result?.email)).toEqual(Array(8).fill('a@example.com'));
    expect(await sessions()).toBe(1);
    // Only one response may replace the cookies, or the browser could keep a dead token.
    const winners = responses.filter(({ written }) => written.length > 0);
    expect(winners).toHaveLength(1);
    const next = new Map(winners[0].jar);
    next.delete(TOKEN_COOKIE_NAME);
    expect((await request(next, auth.getCurrentUser)).result?.email).toBe('a@example.com');
  });

  it('still revokes the session when a used token is replayed later', async () => {
    await request(browser, auth.getCurrentUser);
    await db.usedRefreshToken.updateMany({ data: { createdAt: age(60_000) } });
    expect((await request(browser, auth.getCurrentUser)).result).toBeNull();
    expect(await sessions()).toBe(0);
  });

  it('does not accept a just-used token after sign-out', async () => {
    const { jar } = await request(browser, auth.getCurrentUser);
    await request(jar, auth.revokeCurrentAuthSession);
    expect((await request(browser, auth.getCurrentUser)).result).toBeNull();
  });

  it('rejects a forged token without ending the real session', async () => {
    const forged = new Map([[REFRESH_COOKIE_NAME, `${sessionId}.forged`]]);
    expect((await request(forged, auth.getCurrentUser)).result).toBeNull();
    expect((await request(forged, auth.getCurrentSessionId)).result).toBeNull();
    expect(await sessions()).toBe(1);
  });

  it('counts activity within a minute, so the idle limit is really 15 minutes', async () => {
    const { jar } = await request(browser, auth.getCurrentUser);
    await db.authSession.updateMany({ data: { lastActivityAt: age(60_000) } });
    await request(jar, auth.getCurrentUser);
    const { lastActivityAt } = await db.authSession.findFirstOrThrow();
    expect(Date.now() - lastActivityAt.getTime()).toBeLessThan(5_000);
  });

  it('still signs out after 15 idle minutes', async () => {
    await db.authSession.updateMany({ data: { lastActivityAt: age(SESSION_IDLE_TIMEOUT_MS + 1000) } });
    const { result, jar } = await request(browser, auth.getCurrentUser);
    expect(result).toBeNull();
    expect(jar.get(REFRESH_COOKIE_NAME)).toBeFalsy();
    expect(await sessions()).toBe(0);
  });

  it('knows the current session while a concurrent request is refreshing it', async () => {
    await request(browser, auth.getCurrentUser);
    expect((await request(browser, auth.getCurrentSessionId)).result).toBe(sessionId);
  });

  it('never exposes the password hash', async () => {
    const { accessToken } = await auth.createAuthSession({ userId: (await db.user.findFirstOrThrow()).id, email: 'a@example.com' });
    const signedIn = await request(new Map([[TOKEN_COOKIE_NAME, accessToken]]), auth.getCurrentUser);
    expect(signedIn.result).not.toBeNull();
    expect(JSON.stringify(signedIn.result)).not.toContain('secret-hash');
    const refreshed = await request(browser, auth.getCurrentUser);
    expect(JSON.stringify(refreshed.result)).not.toContain('secret-hash');
  });
});
