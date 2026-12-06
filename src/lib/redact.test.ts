import { describe, expect, it } from 'vitest';
import { isSensitiveName, redact, redactText, REDACTED } from './redact';

describe('fields named like secrets', () => {
  it.each([
    'password', 'newPassword', 'currentPassword', 'password_confirmation', 'token', 'refreshToken', 'accessToken',
    'access_token', 'refresh_token', 'id_token', 'auth_token', 'refreshTokenEncrypted', 'tokenHash', 'client_secret',
    'API_SIGNING_SECRET', 'JWT_SECRET', 'apiKey', 'api-key', 'x-api-key', 'Authorization', 'cookie', 'Set-Cookie',
    'codeVerifier', 'code', 'pin', 'state', 'otp', 'x-signature', 'cvv', 'cardNumber', 'credit_card', 'privateKey',
    'DATABASE_AUTH_TOKEN', 'SENTRY_DSN', 'dsn',
  ])('%s is redacted', (name) => {
    expect(isSensitiveName(name)).toBe(true);
    expect(redact({ [name]: 'value' })).toEqual({ [name]: REDACTED });
  });

  it.each(['userId', 'noteId', 'requestId', 'statusCode', 'status', 'module', 'authorId', 'provider', 'durationMs', 'spinner', 'keyboard'])(
    '%s is kept',
    (name) => {
      expect(isSensitiveName(name)).toBe(false);
      expect(redact({ [name]: 'value' })).toEqual({ [name]: 'value' });
    },
  );

  it('is found at any depth, inside arrays too', () => {
    expect(redact({ a: [{ b: { refreshToken: 'r', ok: 1 } }] })).toEqual({ a: [{ b: { refreshToken: REDACTED, ok: 1 } }] });
  });
});

describe('secrets inside text, whatever field they are in', () => {
  // Built from parts, so the repository's credential scan never sees a token-shaped line.
  const jwt = ['eyJhbGciOiJIUzI1NiJ9', 'eyJ1c2VySWQiOiJ1MSJ9', 'c2lnbmF0dXJlLXZhbHVl'].join('.');

  it.each([
    [`session ${jwt} rejected`, 'session [REDACTED_JWT] rejected'],
    ['Authorization: Bearer abcDEF123456789xyz', 'Authorization: Bearer [REDACTED]'],
    ['use basic authentication or a bearer credential', 'use basic authentication or a bearer credential'],
    ['connect rediss://default:hunter2pass@cache.example.com:6379 failed', 'connect rediss://[REDACTED]@cache.example.com:6379 failed'],
    ['GET https://x.com/cb?code=abc123&state=xyz789&ok=1', 'GET https://x.com/cb?code=[REDACTED]&state=[REDACTED]&ok=1'],
    ['POST body grant_type=x&client_secret=s3cr3t&refresh_token=rt', 'POST body grant_type=x&client_secret=[REDACTED]&refresh_token=[REDACTED]'],
    ['key re_123456789abcdefghijkl leaked', `key ${REDACTED} leaked`],
    ['card 4242 4242 4242 4242 declined', 'card [REDACTED_CARD] declined'],
    ['card 4111-1111-1111-1111', 'card [REDACTED_CARD]'],
    ['sent to jane.doe+notes@example.co.uk', 'sent to [EMAIL]@example.co.uk'],
    ['code=abc123&next=/notes', 'code=[REDACTED]&next=/notes'],
  ])('%s', (input, expected) => {
    expect(redactText(input)).toBe(expected);
  });

  it.each([
    'note 3f2b8c1e-9d4a-4c55-8e1f-0a1b2c3d4e5f saved',
    'order 1234567890123 shipped',
    'at 2026-12-06T10:00:00.000Z took 42 ms',
    'status code 500 from /api/notes',
  ])('leaves ordinary text alone: %s', (text) => {
    expect(redactText(text)).toBe(text);
  });
});

describe('errors and awkward values', () => {
  it('scrubs an error\'s message and stack, and its cause', () => {
    const error = new Error('token exchange failed for jane@example.com', { cause: { access_token: 'at' } });
    const cleaned = redact(error) as unknown as { message: string; stack: string; cause: unknown };
    expect(cleaned.message).toBe('token exchange failed for [EMAIL]@example.com');
    expect(cleaned.stack).not.toContain('jane@');
    expect(cleaned.cause).toEqual({ access_token: REDACTED });
  });

  it('survives cycles and very deep objects, and never changes the original', () => {
    const original: Record<string, unknown> = { password: 'p' };
    original.self = original;
    let deep: Record<string, unknown> = {};
    const root = deep;
    for (let i = 0; i < 20; i++) deep = (deep.next = {}) as Record<string, unknown>;
    expect(redact(original)).toEqual({ password: REDACTED, self: '[Circular]' });
    expect(JSON.stringify(redact(root))).toContain('[Truncated]');
    expect(original.password).toBe('p');
  });

  it('keeps empty secrets visibly empty, which helps debugging without revealing anything', () => {
    expect(redact({ token: '', password: null })).toEqual({ token: '', password: null });
  });
});
