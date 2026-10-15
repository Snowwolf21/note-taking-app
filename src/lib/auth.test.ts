import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  revokeAllUserSessions,
  revokeOtherUserSessions,
} from './auth';

vi.mock('@/lib/db', () => ({
  db: {
    authSession: {
      create: vi.fn().mockResolvedValue({ id: 'test-session-id' }),
      delete: vi.fn().mockResolvedValue({}),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      findUnique: vi.fn(),
    },
  },
}));

vi.mock('next/headers', () => ({
  cookies: vi.fn().mockResolvedValue({
    get: vi.fn(),
    set: vi.fn(),
  }),
}));

describe('Auth Utilities', () => {
  beforeEach(() => {
    vi.clearAllMocks();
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

  describe('JWT Token Signing & Verification', () => {
    it('signs and verifies valid JWT tokens with payload claims', async () => {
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

  describe('Session Invalidation', () => {
    it('revokes all sessions for a user', async () => {
      const { db } = await import('@/lib/db');
      await revokeAllUserSessions('user-to-revoke-123');
      expect(db.authSession.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'user-to-revoke-123' },
      });
    });

    it('revokes other sessions while preserving current session', async () => {
      const { db } = await import('@/lib/db');
      await revokeOtherUserSessions('user-to-revoke-123', 'current-active-session-id');
      expect(db.authSession.deleteMany).toHaveBeenCalledWith({
        where: {
          userId: 'user-to-revoke-123',
          id: { not: 'current-active-session-id' },
        },
      });
    });
  });
});
