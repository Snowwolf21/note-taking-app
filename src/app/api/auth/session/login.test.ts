import { beforeEach, describe, expect, it, vi } from 'vitest';

const { db, verifyPassword } = vi.hoisted(() => ({
  db: { user: { findUnique: vi.fn() }, note: { updateMany: vi.fn() } },
  verifyPassword: vi.fn(async (_password: string, _hash: string) => false),
}));
vi.mock('@/lib/db', () => ({ db }));
vi.mock('@/lib/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth')>()),
  verifyPassword,
}));
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined, set: () => undefined }) }));

import { POST as login } from './route';

const attempt = (email: string) => login(new Request('http://localhost/api/auth/session', {
  method: 'POST',
  body: JSON.stringify({ email, password: 'guess' }),
  headers: { 'x-forwarded-for': `10.1.0.${Math.floor(Math.random() * 250)}` },
}));

describe('a failed login', () => {
  beforeEach(() => vi.clearAllMocks());

  it('checks a password hash even when the email has no account, so timing reveals nothing', async () => {
    db.user.findUnique.mockResolvedValue(null);
    const response = await attempt('nobody@example.com');
    expect(response.status).toBe(401);
    expect(verifyPassword).toHaveBeenCalledTimes(1);
    expect(verifyPassword.mock.calls[0][1]).toMatch(/^\$2[aby]\$10\$/); // a bcrypt hash with the real cost
  });

  it('answers an unknown email and a wrong password the same way', async () => {
    db.user.findUnique.mockResolvedValue(null);
    const unknown = await attempt('nobody@example.com');
    db.user.findUnique.mockResolvedValue({ id: 'u1', email: 'me@example.com', passwordHash: '$2a$10$x' });
    const wrong = await attempt('me@example.com');
    expect([unknown.status, (await unknown.json()).error]).toEqual([wrong.status, (await wrong.json()).error]);
  });

  it('rejects an account that has no password, such as one made with Google', async () => {
    db.user.findUnique.mockResolvedValue({ id: 'u1', email: 'me@example.com', passwordHash: null });
    verifyPassword.mockResolvedValueOnce(true);
    expect((await attempt('me@example.com')).status).toBe(401);
  });
});
