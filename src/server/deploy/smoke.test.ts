import { describe, expect, it } from 'vitest';
import { smokeCheck } from './smoke';

type Route = { status: number; headers?: Record<string, string>; body?: string } | Error;
const GOOD_HTML = '<html><head><link rel="stylesheet" href="/_next/app.css"><script src="/_next/app.js"></script></head><body><a href="http://example.com">a plain link is fine</a></body></html>';

/** A pretend site: each URL answers what the table says, and anything else is a 404. */
function site(routes: Record<string, Route>) {
  const requests: { url: string; headers: Record<string, string> }[] = [];
  const fetch = async (url: string, init: RequestInit) => {
    requests.push({ url, headers: (init.headers ?? {}) as Record<string, string> });
    const route = routes[url] ?? { status: 404 };
    if (route instanceof Error) throw route;
    return new Response(route.body ?? null, { status: route.status, headers: route.headers });
  };
  return { fetch, requests };
}

const healthy: Record<string, Route> = {
  'http://notes.example.com/': { status: 308, headers: { location: 'https://notes.example.com/' } },
  'https://notes.example.com/': { status: 200, headers: { 'strict-transport-security': 'max-age=63072000' }, body: GOOD_HTML },
  'https://notes.example.com/api/health': { status: 200, body: JSON.stringify({ status: 'ok' }) },
};

describe('the deploy smoke test', () => {
  it('passes a healthy https site', async () => {
    expect(await smokeCheck('https://notes.example.com', site(healthy))).toEqual([]);
  });

  it('reports an address with no deployment behind it, as the repo homepage had', async () => {
    const problems = await smokeCheck('https://notes.example.com', site({
      ...healthy,
      'https://notes.example.com/': { status: 404, headers: { 'x-vercel-error': 'DEPLOYMENT_NOT_FOUND' } },
      'https://notes.example.com/api/health': { status: 404 },
    }));
    expect(problems).toEqual([
      'The home page answers 404 (DEPLOYMENT_NOT_FOUND).',
      '/api/health answers 404: the app is not running or cannot reach its database.',
    ]);
  });

  it('reports a redirect loop instead of following it forever', async () => {
    const problems = await smokeCheck('https://notes.example.com', site({
      ...healthy,
      'https://notes.example.com/': { status: 307, headers: { location: 'https://www.notes.example.com/' } },
      'https://www.notes.example.com/': { status: 307, headers: { location: 'https://notes.example.com/' } },
    }));
    expect(problems).toContain('redirect loop: https://notes.example.com/ → https://www.notes.example.com/ → https://notes.example.com/');
  });

  it('reports a site that still serves plain http', async () => {
    const problems = await smokeCheck('https://notes.example.com', site({ ...healthy, 'http://notes.example.com/': { status: 200, body: GOOD_HTML } }));
    expect(problems).toEqual(['http://notes.example.com/ is served without redirecting to https.']);
  });

  it('reports mixed content and a missing HSTS header', async () => {
    const problems = await smokeCheck('https://notes.example.com', site({
      ...healthy,
      'https://notes.example.com/': { status: 200, body: '<img src="http://cdn.example.com/logo.png">' },
    }));
    expect(problems).toHaveLength(2);
    expect(problems[0]).toContain('Strict-Transport-Security');
    expect(problems[1]).toContain('1 resource(s) over plain http');
  });

  it('reports a bad certificate or unknown host', async () => {
    const tlsError = Object.assign(new TypeError('fetch failed'), { cause: { code: 'CERT_HAS_EXPIRED' } });
    const problems = await smokeCheck('https://notes.example.com', site({ ...healthy, 'https://notes.example.com/': tlsError }));
    expect(problems).toContain('https://notes.example.com/ could not be reached: CERT_HAS_EXPIRED');
  });

  it('reports an app that cannot reach its database', async () => {
    const problems = await smokeCheck('https://notes.example.com', site({
      ...healthy, 'https://notes.example.com/api/health': { status: 503, body: JSON.stringify({ status: 'degraded' }) },
    }));
    expect(problems).toEqual(['/api/health answers 503: the app is not running or cannot reach its database.']);
  });

  it('sends the protection bypass secret when given one', async () => {
    const fake = site(healthy);
    await smokeCheck('https://notes.example.com', { ...fake, bypassSecret: 'bypass' });
    expect(fake.requests.every((request) => request.headers['x-vercel-protection-bypass'] === 'bypass')).toBe(true);
  });
});
