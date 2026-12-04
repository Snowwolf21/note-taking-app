import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const apiDir = import.meta.dirname;
const routeFiles = (readdirSync(apiDir, { recursive: true }) as string[])
  .filter((file) => file.endsWith(`${path.sep}route.ts`) || file === 'route.ts');
const source = (file: string) => readFileSync(path.join(apiDir, file), 'utf8');
const methodsOf = (file: string) =>
  [...source(file).matchAll(/export (?:async function|const) (GET|POST|PUT|PATCH|DELETE)\b/g)].map((match) => match[1]);
const urlOf = (file: string) => `/api/${path.dirname(file).split(path.sep).join('/')}`;

/**
 * The public API. A change here is a change to what clients can call, so it should be deliberate:
 * one resource per URL, and the HTTP method says what happens to it.
 */
const API = {
  '/api/account': ['POST'],
  '/api/account/email-verification': ['POST'],
  '/api/account/email-verification/confirm': ['POST'],
  '/api/account/password': ['PUT'],
  '/api/account/password-reset': ['POST'],
  '/api/account/password-reset/confirm': ['POST'],
  '/api/account/settings': ['PATCH'],
  '/api/auth/oauth/[provider]': ['GET'],
  '/api/auth/oauth/[provider]/callback': ['GET'],
  '/api/auth/oauth/providers': ['GET'],
  '/api/auth/session': ['GET', 'POST', 'DELETE'],
  '/api/auth/session/activity': ['POST'],
  '/api/auth/session/refresh': ['POST'],
  '/api/health': ['GET'],
  // The redirect URL registered in the LinkedIn app; LinkedIn's other routes live under /api/social.
  '/api/integrations/linkedin/callback': ['GET'],
  '/api/social/[provider]/callback': ['GET'],
  '/api/social/[provider]/connect': ['GET'],
  '/api/social/accounts': ['GET'],
  '/api/social/accounts/[id]': ['DELETE'],
  '/api/social/publish': ['POST'],
  '/api/v2/notes': ['GET', 'POST'],
  '/api/v2/notes/[id]': ['GET', 'PUT', 'PATCH', 'DELETE'],
};

describe('API routes', () => {
  it('are exactly the documented resources and methods', () => {
    const actual = Object.fromEntries(routeFiles.map((file) => [urlOf(file), methodsOf(file)]));
    expect(actual).toEqual(API);
  });

  it('never choose what to do from an "action" field in the body', () => {
    for (const file of routeFiles) {
      expect(source(file), file).not.toMatch(/\baction\s*===|body\.action|\{\s*action\s*\}\s*=/);
    }
  });

  it('do not serve the retired v1 notes API', () => {
    expect(Object.keys(API).some((url) => url.startsWith('/api/v1'))).toBe(false);
    expect(routeFiles.some((file) => file.startsWith(`v1${path.sep}`))).toBe(false);
  });
});
