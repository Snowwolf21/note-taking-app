import { AuthUnavailableError } from '@/lib/auth-errors';
import { db } from './db';
import { logger } from './logger';
import { setRequestUser } from './request-context';
import { SESSION_ABSOLUTE_TIMEOUT_MS, SESSION_IDLE_TIMEOUT_MS } from './session-constants';
import { clearAuthCookies, readAuthCookies, setAuthCookies } from './auth-cookies';
import { refreshSession } from './auth-sessions';
import { toUserSession, verifyToken, type UserSession } from './auth-tokens';

/**
 * Who is signed in. The rest of the auth code lives beside this file and is re-exported here, so the app
 * (and tests that mock it) only ever import `@/lib/auth`.
 */
export * from './auth-tokens';
export * from './auth-cookies';
export * from './auth-sessions';

/** Must stay below the client's 60s heartbeat interval, or active users look idle. */
const ACTIVITY_WRITE_INTERVAL_MS = 30_000;

/**
 * The signed-in user, if any. Also tells the request's log context whose request this is.
 * Call from route handlers only: it may renew the session, which sets cookies.
 * Returns null when no one is signed in, and throws AuthUnavailableError when that cannot be checked.
 */
export async function getCurrentUser(): Promise<UserSession | null> {
  const user = await resolveCurrentUser();
  setRequestUser(user?.id);
  return user;
}

async function renewCurrentUser(refreshToken: string): Promise<UserSession | null> {
  const result = await refreshSession(refreshToken);
  switch (result.kind) {
    case 'success':
      await setAuthCookies(result.value.accessToken, result.value.refreshToken);
      return result.value.user;
    case 'concurrent':
      return result.user;
    case 'expired':
    case 'reused':
      await clearAuthCookies();
      return null;
    case 'invalid':
      return null;
  }
}

async function resolveCurrentUser(): Promise<UserSession | null> {
  try {
    const now = new Date();
    const { accessToken, refreshToken } = await readAuthCookies();
    const payload = accessToken ? await verifyToken(accessToken) : null;
    if (!payload) {
      // The access cookie lives 15 minutes; an active session outlives it.
      return refreshToken ? await renewCurrentUser(refreshToken) : null;
    }

    const session = await db.authSession.findUnique({ where: { id: payload.sessionId }, include: { user: true } });
    if (!session || session.userId !== payload.userId) return null;

    const absoluteExpired = now.getTime() - session.createdAt.getTime() >= SESSION_ABSOLUTE_TIMEOUT_MS;
    const idleCutoff = new Date(now.getTime() - SESSION_IDLE_TIMEOUT_MS);
    if (absoluteExpired || session.lastActivityAt <= idleCutoff) {
      await db.authSession.deleteMany({
        where: { id: session.id, ...(absoluteExpired ? {} : { lastActivityAt: { lte: idleCutoff } }) },
      });
      await clearAuthCookies();
      return null;
    }

    // Activity is written at most every 30 seconds, and only by the request that sees it stale.
    const activityCutoff = new Date(now.getTime() - ACTIVITY_WRITE_INTERVAL_MS);
    if (session.lastActivityAt <= activityCutoff) {
      await db.authSession.updateMany({
        where: { id: session.id, userId: payload.userId, lastActivityAt: { lte: activityCutoff } },
        data: { lastActivityAt: now },
      });
    }
    return toUserSession(session.user);
  } catch (error) {
    logger.error('Error fetching current user', { error });
    throw new AuthUnavailableError({ cause: error });
  }
}
