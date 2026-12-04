import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthUnavailableError } from '@/lib/auth-errors';

/** The session check fails, as it does when the database is down. */
vi.mock('@/lib/auth', () => ({
  getCurrentUser: async () => { throw new AuthUnavailableError(); },
  getOrCreateGuestId: async () => 'guest_1',
}));
const cookieJar = vi.hoisted(() => new Map<string, string>());
vi.mock('next/headers', () => ({
  cookies: async () => ({ get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name) } : undefined), set: () => undefined }),
}));
vi.mock('@/lib/db', () => ({ db: {} }));

import { GET as listAccounts } from './social/accounts/route';
import { DELETE as disconnect } from './social/accounts/[id]/route';
import { GET as connect } from './social/[provider]/connect/route';
import { POST as publish } from './social/publish/route';
import { GET as socialCallback } from './social/[provider]/callback/route';
import { GET as linkedInCallback } from './integrations/linkedin/callback/route';
import { GET as getSession } from './auth/session/route';
import { POST as activity } from './auth/session/activity/route';
import { PATCH as settings } from './account/settings/route';
import { PUT as changePassword } from './account/password/route';

const APP = 'http://localhost:3000';
const request = (path: string, method = 'GET', body?: object) =>
  new Request(`${APP}${path}`, { method, headers: { origin: APP }, body: body && JSON.stringify(body) });
const params = <T,>(value: T) => ({ params: Promise.resolve(value) });

beforeEach(() => {
  cookieJar.clear();
  vi.stubEnv('APP_URL', APP);
  vi.stubEnv('SOCIAL_TOKEN_ENCRYPTION_KEY', 'a'.repeat(64));
  vi.stubEnv('X_CLIENT_ID', 'x-client');
  vi.stubEnv('LINKEDIN_CLIENT_ID', 'li-client');
  vi.stubEnv('LINKEDIN_CLIENT_SECRET', 'li-secret');
  vi.stubEnv('LINKEDIN_REDIRECT_URI', `${APP}/api/integrations/linkedin/callback`);
});
afterEach(() => vi.unstubAllEnvs());

describe('when the session cannot be checked', () => {
  it.each([
    ['GET /api/social/accounts', () => listAccounts(request('/api/social/accounts'))],
    ['DELETE /api/social/accounts/[id]', () => disconnect(request('/api/social/accounts/a1', 'DELETE'), params({ id: 'a1' }))],
    ['GET /api/social/[provider]/connect', () => connect(request('/api/social/x/connect'), params({ provider: 'x' }))],
    ['POST /api/social/publish', () => publish(request('/api/social/publish', 'POST', {}))],
    ['GET /api/auth/session', () => getSession(request('/api/auth/session'))],
    ['POST /api/auth/session/activity', () => activity(request('/api/auth/session/activity', 'POST'))],
    ['PATCH /api/account/settings', () => settings(request('/api/account/settings', 'PATCH', { colorTheme: 'dark' }))],
    ['PUT /api/account/password', () => changePassword(request('/api/account/password', 'PUT', { currentPassword: 'a', newPassword: 'abcdef' }))],
  ])('%s answers 503 so the client retries, not 401 or a bare 500', async (_name, call) => {
    const response = await call();
    expect(response.status).toBe(503);
    expect(response.headers.get('Retry-After')).toBe('5');
    expect((await response.json()).error).toMatch(/try again/i);
  });

  it('a social connection callback sends the user back with an explanation', async () => {
    cookieJar.set('social_oauth_state_x', JSON.stringify({ state: 'abc', userId: 'u1' }));
    const response = await socialCallback(request('/api/social/x/callback?state=abc&code=c'), params({ provider: 'x' }));
    expect(response.status).toBe(307);
    expect(new URL(response.headers.get('location')!).searchParams.get('social')).toBe('x:unavailable');
  });

  it('the LinkedIn callback sends the user back with an explanation', async () => {
    cookieJar.set('linkedin_oauth_state', 'abc:u1');
    const response = await linkedInCallback(request('/api/integrations/linkedin/callback?state=abc&code=c'));
    expect(response.status).toBe(307);
    expect(new URL(response.headers.get('location')!).searchParams.get('social')).toBe('linkedin:unavailable');
  });
});
