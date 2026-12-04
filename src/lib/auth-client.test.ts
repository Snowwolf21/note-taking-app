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

  it('passes on the server’s explanation', async () => {
    respondWith(async () => Response.json({ error: 'Invalid email or password.' }, { status: 401 }));
    await expect(postAuth('login', {})).rejects.toThrow('Invalid email or password.');
  });
});
