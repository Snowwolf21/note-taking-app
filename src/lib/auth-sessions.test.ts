import { describe, it, expect, vi, beforeEach } from 'vitest';
import { signAccessToken, createAuthSession, rotateRefreshToken, revokeCurrentAuthSession, revokeAllUserSessions, revokeOtherUserSessions, hashToken } from './auth';
import { TOKEN_COOKIE_NAME, REFRESH_COOKIE_NAME } from './session-constants';
import { mockCookieMap, mockCookies } from '@/test/auth-mocks';

vi.mock('@/lib/db', async () => ({ db: (await import('@/test/auth-mocks')).mockDb }));
vi.mock('next/headers', async () => ({ cookies: (await import('@/test/auth-mocks')).mockCookieStore }));

describe('Auth: refresh token rotation and revocation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCookieMap.clear();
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
