import { describe, expect, it } from 'vitest';
import type { ErrorEvent } from '@sentry/nextjs';
import { scrubBreadcrumb, scrubEvent } from './sentry-scrub';
import { sentryOptions } from './sentry-options';

describe('what reaches Sentry', () => {
  it('keeps no cookies, credentials, personal details or secrets from any part of an event', () => {
    const event = scrubEvent({
      type: undefined,
      message: 'Sign-in failed for jane@example.com',
      exception: { values: [{ type: 'Error', value: 'rediss://default:pw123@cache.example.com refused', stacktrace: { frames: [{ vars: { password: 'p', ok: 1 } }] } }] },
      request: {
        url: 'https://notes.example.com/api/auth/oauth/google/callback?code=abc123&state=s1',
        cookies: { auth_token: 'jwt' },
        headers: { Authorization: 'Bearer abc123def456', 'User-Agent': 'test' },
        data: { email: 'jane@example.com', password: 'hunter2' },
      },
      extra: { refreshToken: 'rt' },
      user: { id: 'user-1', email: 'jane@example.com', ip_address: '203.0.113.9' },
      breadcrumbs: [{ category: 'console', message: 'note text here' }, { category: 'fetch', data: { url: '/api/x?token=t1' } }],
    } as ErrorEvent);

    const text = JSON.stringify(event);
    for (const secret of ['jane@', 'pw123', 'hunter2', 'abc123', '"rt"', '"jwt"', '203.0.113.9', 'note text here', 't1"']) {
      expect(text).not.toContain(secret);
    }
    expect(event.request?.cookies).toBeUndefined();
    expect(event.user).toEqual({ id: 'user-1' });
    expect(event.request?.headers).toEqual({ Authorization: '[REDACTED]', 'User-Agent': 'test' });
  });

  it('keeps breadcrumbs useful: what happened stays, what was in it does not', () => {
    expect(scrubBreadcrumb({ category: 'navigation', data: { from: '/notes', to: '/notes/abc' } })).toEqual({ category: 'navigation', data: { from: '/notes', to: '/notes/abc' } });
  });

  it('is off without a DSN, and never collects personal data or traces when on', () => {
    expect(sentryOptions(undefined).enabled).toBe(false);
    const on = sentryOptions('https://k@o1.ingest.us.sentry.io/2');
    expect(on).toMatchObject({ enabled: true, sendDefaultPii: false, tracesSampleRate: 0, beforeSend: scrubEvent });
  });
});
