import { randomBytes, randomUUID } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { db } from './db';
import { logger } from './logger';
import { REFRESH_TOKEN_MAX_AGE_SECONDS } from './session-constants';
import { clearAuthCookies, readAuthCookies, setAuthCookies } from './auth-cookies';
import {
  hashToken, isSessionExpired, parseRefreshToken, signAccessToken, toUserSession, verifyToken, type UserSession,
} from './auth-tokens';

/** Sessions in the database: creating them, rotating refresh tokens, and revoking them. */

type RotationSuccess = { accessToken: string; refreshToken: string; user: UserSession };

export type RefreshResult =
  | { kind: 'success'; value: RotationSuccess }
  // Another request from the same browser rotated this token moments ago. The
  // session is fine, but only that request's response may carry new cookies.
  | { kind: 'concurrent'; user: UserSession }
  | { kind: 'expired' }
  | { kind: 'reused' }
  | { kind: 'invalid' };

/** How long a just-rotated refresh token still identifies its session. It never earns new credentials. */
const REFRESH_REUSE_GRACE_MS = 30_000;

const newRawToken = () => randomBytes(32).toString('hex');

export async function createAuthSession(payload: { userId: string; email: string }) {
  const sessionId = randomUUID();
  const rawRefreshToken = newRawToken();
  const now = new Date();
  await db.authSession.create({
    data: {
      id: sessionId,
      userId: payload.userId,
      refreshTokenHash: hashToken(rawRefreshToken),
      familyId: randomUUID(),
      lastActivityAt: now,
      createdAt: now,
    },
  });
  const accessToken = await signAccessToken({ ...payload, sessionId });
  return { accessToken, refreshToken: `${sessionId}.${rawRefreshToken}`, sessionId };
}

export async function signToken(payload: { userId: string; email: string }): Promise<string> {
  const { accessToken, refreshToken } = await createAuthSession(payload);
  try {
    await setAuthCookies(accessToken, refreshToken);
  } catch {
    // Outside a request cookies cannot be set; the caller still gets the access token.
  }
  return accessToken;
}

/** The session a refresh token belongs to: its current token, or one rotated within the grace window. */
export async function findSessionByRefreshToken(refreshToken: string) {
  const parsed = parseRefreshToken(refreshToken);
  if (!parsed) return null;
  const session = await db.authSession.findUnique({ where: { id: parsed.sessionId }, include: { user: true } });
  if (!session?.refreshTokenHash) return null;
  if (session.refreshTokenHash === parsed.tokenHash) return session;

  const used = await db.usedRefreshToken.findUnique({ where: { tokenHash: parsed.tokenHash } });
  const justRotated = used?.familyId === session.familyId && Date.now() - used.createdAt.getTime() < REFRESH_REUSE_GRACE_MS;
  return justRotated ? session : null;
}

export async function refreshSession(refreshToken: string): Promise<RefreshResult> {
  const parsed = parseRefreshToken(refreshToken);
  if (!parsed) return { kind: 'invalid' };
  const { sessionId, tokenHash } = parsed;
  const rawToken = newRawToken();
  const now = new Date();

  const result = await db.$transaction(
    async (tx: Prisma.TransactionClient): Promise<RefreshResult | { kind: 'already-rotated' }> => {
      const usedToken = await tx.usedRefreshToken.findUnique({ where: { tokenHash } });
      if (usedToken) {
        if (now.getTime() - usedToken.createdAt.getTime() < REFRESH_REUSE_GRACE_MS) return { kind: 'already-rotated' };
        // Replayed long after rotation: treat it as stolen. The used-token records
        // stay until they expire so further reuse remains detectable.
        await tx.authSession.deleteMany({ where: { familyId: usedToken.familyId } });
        logger.warn('Refresh token reuse detected; token family revoked', { familyId: usedToken.familyId, userId: usedToken.userId });
        return { kind: 'reused' };
      }

      const session = await tx.authSession.findUnique({ where: { id: sessionId }, include: { user: true } });
      if (!session?.refreshTokenHash) return { kind: 'invalid' };

      // Sign before consuming the old token, so a signing failure does not consume it.
      const accessToken = await signAccessToken({ userId: session.user.id, email: session.user.email, sessionId: session.id });

      if (session.refreshTokenHash === tokenHash && isSessionExpired(session, now.getTime())) {
        await tx.authSession.deleteMany({ where: { id: session.id } });
        return { kind: 'expired' };
      }

      // Compare-and-swap: only one request can replace the old hash.
      const updated = await tx.authSession.updateMany({
        where: { id: session.id, refreshTokenHash: tokenHash },
        data: { refreshTokenHash: hashToken(rawToken), lastActivityAt: now },
      });
      if (updated.count !== 1) return { kind: 'already-rotated' };

      await tx.usedRefreshToken.create({
        data: {
          tokenHash,
          familyId: session.familyId,
          userId: session.userId,
          expiresAt: new Date(now.getTime() + REFRESH_TOKEN_MAX_AGE_SECONDS * 1000),
        },
      });
      return {
        kind: 'success',
        value: { accessToken, refreshToken: `${session.id}.${rawToken}`, user: toUserSession(session.user) },
      };
    }
  );

  if (result.kind !== 'already-rotated') return result;
  // Also rejects forged tokens, which fail the swap without ever having been issued.
  const session = await findSessionByRefreshToken(refreshToken);
  return session && !isSessionExpired(session)
    ? { kind: 'concurrent', user: toUserSession(session.user) }
    : { kind: 'invalid' };
}

export async function rotateRefreshToken(refreshToken: string): Promise<RotationSuccess | null> {
  const result = await refreshSession(refreshToken);
  return result.kind === 'success' ? result.value : null;
}

export async function getCurrentSessionId(): Promise<string | null> {
  const { accessToken, refreshToken } = await readAuthCookies();
  const payload = accessToken ? await verifyToken(accessToken) : null;
  if (payload) return payload.sessionId;

  const session = refreshToken ? await findSessionByRefreshToken(refreshToken) : null;
  if (!session) return null;
  if (isSessionExpired(session)) {
    await db.authSession.deleteMany({ where: { id: session.id } });
    return null;
  }
  return session.id;
}

export async function revokeAllUserSessions(userId: string): Promise<void> {
  await db.$transaction(async (tx) => {
    await tx.authSession.deleteMany({ where: { userId } });
    await tx.usedRefreshToken.deleteMany({ where: { userId } });
  });
}

export async function revokeOtherUserSessions(userId: string, exceptSessionId?: string): Promise<void> {
  await db.$transaction(async (tx) => {
    await tx.authSession.deleteMany({
      where: { userId, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
    });
  });
}

export async function revokeCurrentAuthSession(): Promise<void> {
  try {
    const { accessToken, refreshToken } = await readAuthCookies();
    const payload = accessToken ? await verifyToken(accessToken) : null;
    if (payload?.sessionId) {
      await db.authSession.deleteMany({ where: { id: payload.sessionId } });
      return;
    }
    const session = refreshToken ? await findSessionByRefreshToken(refreshToken) : null;
    if (session) await db.authSession.deleteMany({ where: { id: session.id } });
  } finally {
    await clearAuthCookies();
  }
}
