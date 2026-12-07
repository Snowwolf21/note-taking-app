import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SignJWT } from 'jose';
import { hashPassword, verifyPassword, signToken, verifyToken } from './auth';
import { mockCookieMap } from '@/test/auth-mocks';

vi.mock('@/lib/db', async () => ({ db: (await import('@/test/auth-mocks')).mockDb }));
vi.mock('next/headers', async () => ({ cookies: (await import('@/test/auth-mocks')).mockCookieStore }));

describe('Auth: passwords and access tokens', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCookieMap.clear();
  });

  describe('Password Hashing & Verification', () => {
    it('hashes passwords securely and verifies matching password', async () => {
      const password = 'SuperSecretPassword123!';
      const hash = await hashPassword(password);

      expect(hash).toBeDefined();
      expect(hash).not.toBe(password);
      expect(hash.startsWith('$2')).toBe(true);

      const isValid = await verifyPassword(password, hash);
      expect(isValid).toBe(true);
    });

    it('rejects incorrect passwords', async () => {
      const password = 'CorrectPassword123';
      const hash = await hashPassword(password);

      const isValid = await verifyPassword('WrongPassword!', hash);
      expect(isValid).toBe(false);
    });

    it('generates different hashes for identical passwords due to salting', async () => {
      const password = 'TestSamePassword';
      const hash1 = await hashPassword(password);
      const hash2 = await hashPassword(password);

      expect(hash1).not.toBe(hash2);
      expect(await verifyPassword(password, hash1)).toBe(true);
      expect(await verifyPassword(password, hash2)).toBe(true);
    });
  });

  describe('Short Expiration Access Token & JWT Verification', () => {
    it('signs and verifies valid JWT access tokens with claims', async () => {
      const payload = { userId: 'user-uuid-123', email: 'test@example.com' };
      const token = await signToken(payload);

      expect(typeof token).toBe('string');
      expect(token.split('.').length).toBe(3);

      const verified = await verifyToken(token);
      expect(verified).not.toBeNull();
      expect(verified?.userId).toBe(payload.userId);
      expect(verified?.email).toBe(payload.email);
      expect(verified?.sessionId).toBeDefined();
    });

    it('returns null for expired JWT tokens', async () => {
      const secret = new TextEncoder().encode(process.env.JWT_SECRET || 'fallback-secret-for-tests-only-min-32-chars!');
      const expiredToken = await new SignJWT({
        userId: 'user-123',
        email: 'expired@example.com',
        sessionId: 'session-123',
      })
        .setProtectedHeader({ alg: 'HS256' })
        .setIssuedAt(Math.floor(Date.now() / 1000) - 100)
        .setExpirationTime(Math.floor(Date.now() / 1000) - 10) // Expired 10 seconds ago
        .sign(secret);

      const result = await verifyToken(expiredToken);
      expect(result).toBeNull();
    });

    it('returns null for invalid or tampered tokens', async () => {
      const payload = { userId: 'user-uuid-456', email: 'tamper@example.com' };
      const token = await signToken(payload);

      const parts = token.split('.');
      const tamperedToken = `${parts[0]}.${parts[1]}.invalidsignature123`;

      const result = await verifyToken(tamperedToken);
      expect(result).toBeNull();
    });

    it('returns null for empty or malformed token strings', async () => {
      expect(await verifyToken('')).toBeNull();
      expect(await verifyToken('not.a.token')).toBeNull();
    });
  });
});
