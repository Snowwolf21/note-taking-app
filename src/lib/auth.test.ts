import { describe, it, expect, vi, beforeEach } from 'vitest';
import { signAccessToken, getCurrentUser } from './auth';
import { SESSION_IDLE_TIMEOUT_MS, SESSION_ABSOLUTE_TIMEOUT_MS, TOKEN_COOKIE_NAME } from './session-constants';
import { AuthUnavailableError } from './auth-errors';
import { mockCookieMap } from '@/test/auth-mocks';

vi.mock('@/lib/db', async () => ({ db: (await import('@/test/auth-mocks')).mockDb }));
vi.mock('next/headers', async () => ({ cookies: (await import('@/test/auth-mocks')).mockCookieStore }));

describe('Auth: the signed-in user and session timeouts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCookieMap.clear();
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
});
