import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { middleware } from './middleware';

const call = (url: string, headers: Record<string, string> = {}) =>
  middleware(new NextRequest(`http://localhost${url}`, { headers }));

describe('notes API versions', () => {
  it('serves v2 at the unversioned URL', async () => {
    const response = await call('/api/notes/n1');
    expect(response.headers.get('x-middleware-rewrite')).toBe('http://localhost/api/v2/notes/n1');
  });

  it.each([
    ['/api/v1/notes', {}],
    ['/api/v1/notes/n1', {}],
    ['/api/notes', { 'accept-version': '1' }],
    ['/api/notes/n1', { accept: 'application/json; version=1' }],
  ])('answers a v1 request to %s with 410 Gone and where to go instead', async (url, headers) => {
    const response = await call(url, headers);
    expect(response.status).toBe(410);
    expect((await response.json()).error).toMatch(/\/api\/notes/);
    expect(response.headers.get('x-middleware-rewrite')).toBeNull();
  });
});

describe('cross-site requests', () => {
  const send = (url: string, method: string, headers: Record<string, string>) =>
    middleware(new NextRequest(`http://localhost${url}`, { method, headers }));
  const routes = [
    ['/api/auth/session', 'POST'],
    ['/api/auth/session', 'DELETE'],
    ['/api/account', 'POST'],
    ['/api/account/settings', 'PATCH'],
    ['/api/account/password', 'PUT'],
    ['/api/social/publish', 'POST'],
    ['/api/notes', 'POST'],
  ];

  it.each(routes)('are refused for %s %s', async (url, method) => {
    expect((await send(url, method, { origin: 'https://evil.example' })).status).toBe(403);
    expect((await send(url, method, { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
  });

  it.each(routes.filter(([url]) => !url.startsWith('/api/notes')))('are not confused with same-origin ones for %s %s', async (url, method) => {
    expect((await send(url, method, { origin: 'http://localhost' })).status).not.toBe(403);
    expect((await send(url, method, {})).status).not.toBe(403);
  });

  it('do not affect reading', async () => {
    expect((await send('/api/auth/session', 'GET', { 'sec-fetch-site': 'cross-site' })).status).not.toBe(403);
  });
});
