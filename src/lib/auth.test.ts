import { describe, it, expect, vi, beforeEach } from 'vitest';
import { SignJWT } from 'jose';
import {
  hashPassword,
  verifyPassword,
  signToken,
  signAccessToken,
  createAuthSession,
  verifyToken,
  rotateRefreshToken,
  getCurrentUser,
  revokeCurrentAuthSession,
  revokeAllUserSessions,
  revokeOtherUserSessions,
  hashToken,
} from './auth';
import {
  SESSION_IDLE_TIMEOUT_MS,
  SESSION_ABSOLUTE_TIMEOUT_MS,
  TOKEN_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
} from './session-constants';
import { AuthUnavailableError } from './auth-errors';

const mockCookieMap = new Map<string, string>();
const mockCookies = {
  get: vi.fn((name: string) => {
    const val = mockCookieMap.get(name);
    return val !== undefined ? { name, value: val } : undefined;
  }),
  set: vi.fn((name: string, value: string) => {
    mockCookieMap.set(name, value);
  }),
};

vi.mock('@/lib/db', () => {
  const db = {
    authSession: {
      create: vi.fn().mockResolvedValue({ id: 'test-session-id' }),
      delete: vi.fn().mockResolvedValue({}),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      findUnique: vi.fn(),
      update: vi.fn().mockResolvedValue({}),
      updateMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    usedRefreshToken: {
      create: vi.fn().mockResolvedValue({}),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      findUnique: vi.fn(),
    },
  };
  return { db: { ...db, $transaction: vi.fn((run: (tx: typeof db) => unknown) => run(db)) } };
});

vi.mock('next/headers', () => ({
  cookies: vi.fn().mockImplementation(() => Promise.resolve(mockCookies)),
}));

describe('Auth Utilities & Security Audit Remediations', () => {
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

  describe('Idle & Absolute Session Timeouts in getCurrentUser()', () => {
    it('returns user when session is active and within both idle and absolute limits', async () => {
      const { db } = await import('@/lib/db');
      const token = await signAccessToken({ userId: 'u1', email: 'u1@test.com', sessionId: 'sess-active' });
      mockCookieMap.set(TOKEN_COOKIE_NAME, token);

      const mockUser = { id: 'u1', email: 'u1@test.com', fontTheme: 'sans', colorTheme: 'dark' };
      vi.mocked(db.authSession.findUnique).mockResolvedValueOnce({
        id: 'sess-active',
        userId: 'u1',
        refreshTokenHash: 'hash',
        familyId: 'fam-1',
        createdAt: new Date(Date.now() - 3600 * 1000), // 1 hour ago (within 7 days)
        lastActivityAt: new Date(Date.now() - 60 * 1000), // 1 minute ago (within 15 min)
        user: mockUser,
      } as any);

      const user = await getCurrentUser();
      expect(user).toEqual({ ...mockUser, emailVerified: false });
    });

    it('rejects and purges session when idle timeout (>15 min) is exceeded', async () => {
      const { db } = await import('@/lib/db');
      const token = await signAccessToken({ userId: 'u1', email: 'u1@test.com', sessionId: 'sess-idle' });
      mockCookieMap.set(TOKEN_COOKIE_NAME, token);

      vi.mocked(db.authSession.findUnique).mockResolvedValueOnce({
        id: 'sess-idle',
        userId: 'u1',
        refreshTokenHash: 'hash',
        familyId: 'fam-1',
        createdAt: new Date(Date.now() - 3600 * 1000),
        lastActivityAt: new Date(Date.now() - (SESSION_IDLE_TIMEOUT_MS + 5000)), // 15m 5s ago
        user: { id: 'u1', email: 'u1@test.com' },
      } as any);

      const user = await getCurrentUser();
      expect(user).toBeNull();
      expect(db.authSession.deleteMany).toHaveBeenCalledWith({
        where: expect.objectContaining({ id: 'sess-idle' }),
      });
    });

    it('rejects and purges session when absolute timeout (>7 days) is exceeded even if recently active', async () => {
      const { db } = await import('@/lib/db');
      const token = await signAccessToken({ userId: 'u1', email: 'u1@test.com', sessionId: 'sess-expired-abs' });
      mockCookieMap.set(TOKEN_COOKIE_NAME, token);

      vi.mocked(db.authSession.findUnique).mockResolvedValueOnce({
        id: 'sess-expired-abs',
        userId: 'u1',
        refreshTokenHash: 'hash',
        familyId: 'fam-1',
        createdAt: new Date(Date.now() - (SESSION_ABSOLUTE_TIMEOUT_MS + 10000)), // 7 days + 10s ago
        lastActivityAt: new Date(Date.now() - 1000), // Active 1 second ago!
        user: { id: 'u1', email: 'u1@test.com' },
      } as any);

      const user = await getCurrentUser();
      expect(user).toBeNull();
      expect(db.authSession.deleteMany).toHaveBeenCalledWith({
        where: { id: 'sess-expired-abs' },
      });
    });

    it('throws AuthUnavailableError instead of reporting signed out when the database fails', async () => {
      const { db } = await import('@/lib/db');
      const token = await signAccessToken({ userId: 'user-1', email: 'a@example.com', sessionId: 'sess-1' });
      mockCookieMap.set(TOKEN_COOKIE_NAME, token);
      vi.mocked(db.authSession.findUnique).mockRejectedValueOnce(new Error('database is locked'));

      await expect(getCurrentUser()).rejects.toBeInstanceOf(AuthUnavailableError);
    });

    it('rejects when token is cryptographically valid but session was revoked server-side (missing in DB)', async () => {
      const { db } = await import('@/lib/db');
      const token = await signAccessToken({ userId: 'u-revoked', email: 'revoked@test.com', sessionId: 'sess-deleted' });
      mockCookieMap.set(TOKEN_COOKIE_NAME, token);

      vi.mocked(db.authSession.findUnique).mockResolvedValueOnce(null);

      const user = await getCurrentUser();
      expect(user).toBeNull();
    });
  });

  describe('Refresh Token Rotation & Reuse Detection', () => {
    it('creates auth session with hashed refresh token and familyId', async () => {
      const { db } = await import('@/lib/db');
      const sessionData = await createAuthSession({ userId: 'user-new', email: 'new@example.com' });

      expect(sessionData.accessToken).toBeDefined();
      expect(sessionData.refreshToken).toBeDefined();
      expect(sessionData.sessionId).toBeDefined();

      expect(db.authSession.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          userId: 'user-new',
          refreshTokenHash: expect.any(String),
          familyId: expect.any(String),
        }),
      });
    });

    it('rotates refresh token, records old token in used tokens, and issues new tokens', async () => {
      const { db } = await import('@/lib/db');
      const rawToken = 'abcdef0123456789abcdef0123456789';
      const tokenHash = hashToken(rawToken);
      const sessionId = 'session-rotate';
      const refreshToken = `${sessionId}.${rawToken}`;

      vi.mocked(db.usedRefreshToken.findUnique).mockResolvedValueOnce(null); // not reused
      vi.mocked(db.authSession.findUnique).mockResolvedValueOnce({
        id: sessionId,
        userId: 'u123',
        refreshTokenHash: tokenHash,
        familyId: 'family-456',
        createdAt: new Date(),
        lastActivityAt: new Date(),
        user: { id: 'u123', email: 'u123@test.com', fontTheme: 'sans', colorTheme: 'dark' },
      } as any);

      const result = await rotateRefreshToken(refreshToken);

      expect(result).not.toBeNull();
      expect(result?.accessToken).toBeDefined();
      expect(result?.refreshToken).toBeDefined();
      expect(result?.refreshToken).not.toBe(refreshToken); // rotated!

      // Verified old hash stored in usedRefreshToken
      expect(db.usedRefreshToken.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tokenHash,
          familyId: 'family-456',
          userId: 'u123',
        }),
      });

      // Verified session updated with new hash
      expect(db.authSession.updateMany).toHaveBeenCalledWith({
        where: { id: sessionId, refreshTokenHash: tokenHash },
        data: expect.objectContaining({
          refreshTokenHash: expect.any(String),
        }),
      });
    });

    it('detects refresh token reuse and immediately revokes entire token family', async () => {
      const { db } = await import('@/lib/db');
      const rawToken = 'stolen-token-secret-123';
      const tokenHash = hashToken(rawToken);
      const sessionId = 'session-stolen';
      const refreshToken = `${sessionId}.${rawToken}`;

      // Simulate token already existing in used tokens
      vi.mocked(db.usedRefreshToken.findUnique).mockResolvedValueOnce({
        id: 'used-1',
        tokenHash,
        familyId: 'compromised-family-999',
        userId: 'victim-user',
        expiresAt: new Date(Date.now() + 60000),
        createdAt: new Date(Date.now() - 60_000), // rotated well before this replay
      } as any);

      const result = await rotateRefreshToken(refreshToken);

      expect(result).toBeNull();

      // Ensure entire family was revoked
      expect(db.authSession.deleteMany).toHaveBeenCalledWith({
        where: { familyId: 'compromised-family-999' },
      });
      // Used-token records are kept until they expire so later reuse stays detectable.
      expect(db.usedRefreshToken.deleteMany).not.toHaveBeenCalled();
    });
  });

  describe('Server-Side Revocation on Logout', () => {
    it('revokes current session in database and clears cookies', async () => {
      const { db } = await import('@/lib/db');
      const token = await signAccessToken({ userId: 'u-logout', email: 'logout@test.com', sessionId: 'sess-to-logout' });
      mockCookieMap.set(TOKEN_COOKIE_NAME, token);

      await revokeCurrentAuthSession();

      expect(db.authSession.deleteMany).toHaveBeenCalledWith({
        where: { id: 'sess-to-logout' },
      });

      expect(mockCookies.set).toHaveBeenCalledWith(TOKEN_COOKIE_NAME, '', expect.objectContaining({ maxAge: 0 }));
      expect(mockCookies.set).toHaveBeenCalledWith(REFRESH_COOKIE_NAME, '', expect.objectContaining({ maxAge: 0 }));
    });

    it('revokes all sessions for a user', async () => {
      const { db } = await import('@/lib/db');
      await revokeAllUserSessions('user-to-revoke-123');
      expect(db.authSession.deleteMany).toHaveBeenCalledWith({
        where: { userId: 'user-to-revoke-123' },
      });
      expect(db.usedRefreshToken.deleteMany).toHaveBeenCalledWith({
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
