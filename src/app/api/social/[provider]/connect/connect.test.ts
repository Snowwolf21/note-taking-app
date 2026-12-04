import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/auth', () => ({ getCurrentUser: async () => ({ id: 'u1' }) }));

import { GET } from './route';

const connect = (provider: string) =>
  GET(new Request(`http://localhost:3000/api/social/${provider}/connect`), { params: Promise.resolve({ provider }) });

describe('connecting LinkedIn', () => {
  beforeEach(() => {
    vi.stubEnv('APP_URL', 'http://localhost:3000');
    vi.stubEnv('LINKEDIN_CLIENT_ID', 'client');
    vi.stubEnv('LINKEDIN_CLIENT_SECRET', 'secret');
    vi.stubEnv('LINKEDIN_REDIRECT_URI', 'http://localhost:3000/api/integrations/linkedin/callback');
    vi.stubEnv('SOCIAL_TOKEN_ENCRYPTION_KEY', 'a'.repeat(64));
  });
  afterEach(() => vi.unstubAllEnvs());

  it('goes straight to LinkedIn from the shared social route', async () => {
    const response = await connect('linkedin');
    expect(response.status).toBe(307);
    const location = new URL(response.headers.get('location')!);
    expect(location.origin + location.pathname).toBe('https://www.linkedin.com/oauth/v2/authorization');
    expect(location.searchParams.get('redirect_uri')).toBe('http://localhost:3000/api/integrations/linkedin/callback');
    expect(location.searchParams.get('state')).toBeTruthy();
  });

  it('remembers who asked, for the registered callback URL only', async () => {
    const response = await connect('linkedin');
    const cookie = response.headers.get('set-cookie')!;
    expect(cookie).toMatch(/^linkedin_oauth_state=[\w-]+%3Au1;/);
    expect(cookie).toMatch(/Path=\/api\/integrations\/linkedin\/callback/);
    expect(cookie).toMatch(/HttpOnly/);
  });

  it('explains a missing configuration instead of redirecting', async () => {
    vi.stubEnv('LINKEDIN_CLIENT_ID', '');
    const response = await connect('linkedin');
    expect(response.status).toBe(503);
    expect((await response.json()).error).toMatch(/LinkedIn OAuth is not configured/);
  });
});
