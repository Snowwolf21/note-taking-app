import { afterEach, describe, expect, it, vi } from 'vitest';
import { postAuth } from './auth-client';

describe('postAuth', () => {
  afterEach(() => vi.unstubAllGlobals());
  const respondWith = (fetchMock: () => Promise<Response>) => vi.stubGlobal('fetch', vi.fn(fetchMock));

  it('returns the data on success', async () => {
    respondWith(async () => Response.json({ user: { id: 'u' } }));
    await expect(postAuth('login', {})).resolves.toEqual({ user: { id: 'u' } });
  });

  it('never shows browser or parser errors to the user', async () => {
    respondWith(async () => { throw new TypeError('Failed to fetch'); });
    await expect(postAuth('login', {})).rejects.toThrow(/check your connection/i);
    respondWith(async () => new Response('<html>Bad gateway</html>', { status: 502 }));
    await expect(postAuth('login', {})).rejects.toThrow(/went wrong on our side/i);
  });

  it.each([
    ['login', 'POST', '/api/auth/session'],
    ['register', 'POST', '/api/account'],
    ['change-password', 'PUT', '/api/account/password'],
    ['send-verification', 'POST', '/api/account/email-verification'],
    ['verify-email', 'POST', '/api/account/email-verification/confirm'],
    ['forgot-password', 'POST', '/api/account/password-reset'],
    ['reset-password', 'POST', '/api/account/password-reset/confirm'],
  ] as const)('sends %s to its own endpoint, with only the form fields', async (action, method, url) => {
    const fetchMock = vi.fn(async () => Response.json({}));
    vi.stubGlobal('fetch', fetchMock);
    await postAuth(action, { email: 'me@example.com' });
    expect(fetchMock).toHaveBeenCalledWith(url, expect.objectContaining({ method, body: '{"email":"me@example.com"}' }));
  });

  it('passes on the server’s explanation', async () => {
    respondWith(async () => Response.json({ error: 'Invalid email or password.' }, { status: 401 }));
    await expect(postAuth('login', {})).rejects.toThrow('Invalid email or password.');
  });
});
