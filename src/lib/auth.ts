import bcrypt from 'bcryptjs';
import { AuthUnavailableError } from '@/lib/auth-errors';
import { SignJWT, jwtVerify } from 'jose';
import { randomBytes, randomUUID,  hash } from 'node:crypto';
import { cookies } from 'next/headers';
import type { Prisma } from '@prisma/client';
import { db } from './db';
import {
  SESSION_IDLE_TIMEOUT_MS,
  SESSION_ABSOLUTE_TIMEOUT_MS,
  ACCESS_TOKEN_MAX_AGE_SECONDS,
  REFRESH_TOKEN_MAX_AGE_SECONDS,
  TOKEN_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  GUEST_COOKIE_NAME,
  GUEST_COOKIE_MAX_AGE_SECONDS,
} from './session-constants';
import { logger } from './logger';
import { setRequestUser } from './request-context';


type RotationSuccess = {
  accessToken: string;
  refreshToken: string;
  user: UserSession;
};

type RefreshResult =
  | { kind: 'success'; value: RotationSuccess }
  // Another request from the same browser rotated this token moments ago. The
  // session is fine, but only that request's response may carry new cookies.
  | { kind: 'concurrent'; user: UserSession }
  | { kind: 'expired' }
  | { kind: 'reused' }
  | { kind: 'invalid' };

/** How long a just-rotated refresh token still identifies its session. It never earns new credentials. */
const REFRESH_REUSE_GRACE_MS = 30_000;

/** Must stay below the client's 60s heartbeat interval, or active users look idle. */
const ACTIVITY_WRITE_INTERVAL_MS = 30_000;

const jwtSecretEnv = process.env.JWT_SECRET;
if (!jwtSecretEnv) {
  throw new Error(
    'FATAL: JWT_SECRET environment variable is not set. ' +
    'Add it to your .env.local file before starting the server.'
  );
}

const JWT_SECRET = new TextEncoder().encode(jwtSecretEnv);

export interface UserSession {
  id: string;
  email: string;
  name?: string | null;
  fontTheme: string;
  colorTheme: string;
  /** Whether the owner has confirmed they receive mail at `email`. */
  emailVerified: boolean;
}

/** Copies only the public fields, so the password hash can never reach a response. */
function toUserSession(user: Omit<UserSession, 'emailVerified'> & { emailVerifiedAt?: Date | null }): UserSession {
  const { id, email, name, fontTheme, colorTheme } = user;
  return { id, email, name, fontTheme, colorTheme, emailVerified: Boolean(user.emailVerifiedAt) };
}

function isSessionExpired(session: { createdAt: Date; lastActivityAt: Date }, now = Date.now()): boolean {
  return (
    now - session.createdAt.getTime() >= SESSION_ABSOLUTE_TIMEOUT_MS ||
    now - session.lastActivityAt.getTime() >= SESSION_IDLE_TIMEOUT_MS
  );
}

function parseRefreshToken(token: string): { sessionId: string; tokenHash: string } | null {
  const [sessionId, rawToken, ...extraParts] = token.split('.');
  if (!sessionId || !rawToken || extraParts.length > 0) return null;
  return { sessionId, tokenHash: hashToken(rawToken) };
}

export interface AuthTokenPayload {
  userId: string;
  email: string;
  sessionId: string;
}

export function hashToken(token: string): string {
  return hash('sha256',token);
}

export async function getOrCreateGuestId(): Promise<string> {
  const cookieStore = await cookies();
  let guestId = cookieStore.get(GUEST_COOKIE_NAME)?.value;
  if (!guestId) {
    guestId = `guest_${randomBytes(32).toString('base64url')}`;
    cookieStore.set(GUEST_COOKIE_NAME, guestId, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: GUEST_COOKIE_MAX_AGE_SECONDS,
    });
  }
  return guestId;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function signAccessToken(payload: { userId: string; email: string; sessionId: string }): Promise<string> {
  return  new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_MAX_AGE_SECONDS}s`)
    .sign(JWT_SECRET);
}

export async function createAuthSession(payload: { userId: string; email: string }): Promise<{
  accessToken: string;
  refreshToken: string;
  sessionId: string;
}> {
  const sessionId = randomUUID();
  const familyId = randomUUID();
  const rawRefreshToken = randomBytes(32).toString('hex');
  const refreshTokenHash = hashToken(rawRefreshToken);
  const now = new Date();

  await db.authSession.create({
    data: {
      id: sessionId,
      userId: payload.userId,
      refreshTokenHash,
      familyId,
      lastActivityAt: now,
      createdAt: now,
    },
  });

  const accessToken = await signAccessToken({
    userId: payload.userId,
    email: payload.email,
    sessionId,
  });

  const refreshToken = `${sessionId}.${rawRefreshToken}`;

  return { accessToken, refreshToken, sessionId };
}

export async function signToken(payload: { userId: string; email: string }): Promise<string> {
  const { accessToken, refreshToken } = await createAuthSession(payload);
  try {
    await setAuthCookies(accessToken, refreshToken);
  } catch(err) {
    // In contexts where cookies cannot be directly set, return accessToken
    // logger.warn('Authentication cookies could not be set in this context:', accessToken);
  }
  return accessToken;
}

export async function verifyToken(token: string): Promise<AuthTokenPayload | null> {
  try {
    const verified = await jwtVerify(token, JWT_SECRET);
    const { userId, email, sessionId } = verified.payload;
    if (
      typeof userId !== 'string' ||
      typeof email !== 'string' ||
      typeof sessionId !== 'string'
    ) {
      return null;
    }
    return { userId, email, sessionId };
  } catch {
    return null;
  }
}

export async function setAuthCookies(accessToken: string, refreshToken: string) {
  const cookieStore = await cookies();
  cookieStore.set(TOKEN_COOKIE_NAME, accessToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: ACCESS_TOKEN_MAX_AGE_SECONDS,
  });

  cookieStore.set(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: REFRESH_TOKEN_MAX_AGE_SECONDS,
  });
}

export async function setAuthCookie(token: string) {
  const cookieStore = await cookies();
  cookieStore.set(TOKEN_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: ACCESS_TOKEN_MAX_AGE_SECONDS,
  });
}

export async function clearAuthCookies() {
  try {
    const cookieStore = await cookies();
    cookieStore.set(TOKEN_COOKIE_NAME, '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
    cookieStore.set(REFRESH_COOKIE_NAME, '', {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
  } catch(error) {
    // Ignore in non-cookie contexts
    // logger.warn('Authentication cookies could not be cleared in this context:', error);
  }
}


/** The session a refresh token belongs to: its current token, or one rotated within the grace window. */
async function findSessionByRefreshToken(refreshToken: string) {
  const parsed = parseRefreshToken(refreshToken);
  if (!parsed) return null;

  const session = await db.authSession.findUnique({
    where: { id: parsed.sessionId },
    include: { user: true },
  });
  if (!session?.refreshTokenHash) return null;
  if (session.refreshTokenHash === parsed.tokenHash) return session;

  const used = await db.usedRefreshToken.findUnique({ where: { tokenHash: parsed.tokenHash } });
  const justRotated =
    used?.familyId === session.familyId &&
    Date.now() - used.createdAt.getTime() < REFRESH_REUSE_GRACE_MS;
  return justRotated ? session : null;
}

export async function refreshSession(refreshToken: string): Promise<RefreshResult> {
  const parsed = parseRefreshToken(refreshToken);
  if (!parsed) return { kind: 'invalid' };

  const { sessionId, tokenHash } = parsed;
  const newRawToken = randomBytes(32).toString('hex');
  const now = new Date();

  const result = await db.$transaction(
    async (tx: Prisma.TransactionClient): Promise<RefreshResult | { kind: 'already-rotated' }> => {
      const usedToken = await tx.usedRefreshToken.findUnique({ where: { tokenHash } });
      if (usedToken) {
        if (now.getTime() - usedToken.createdAt.getTime() < REFRESH_REUSE_GRACE_MS) {
          return { kind: 'already-rotated' };
        }
        // Replayed long after rotation: treat it as stolen. The used-token records
        // stay until they expire so further reuse remains detectable.
        await tx.authSession.deleteMany({ where: { familyId: usedToken.familyId } });
        logger.warn('Refresh token reuse detected; token family revoked', {
          familyId: usedToken.familyId,
          userId: usedToken.userId,
        });
        return { kind: 'reused' };
      }

      const session = await tx.authSession.findUnique({
        where: { id: sessionId },
        include: { user: true },
      });
      if (!session?.refreshTokenHash) return { kind: 'invalid' };

      // Sign before consuming the old token, so a signing failure does not consume it.
      const accessToken = await signAccessToken({
        userId: session.user.id,
        email: session.user.email,
        sessionId: session.id,
      });

      if (session.refreshTokenHash === tokenHash && isSessionExpired(session, now.getTime())) {
        await tx.authSession.deleteMany({ where: { id: session.id } });
        return { kind: 'expired' };
      }

      // Compare-and-swap: only one request can replace the old hash.
      const updated = await tx.authSession.updateMany({
        where: { id: session.id, refreshTokenHash: tokenHash },
        data: { refreshTokenHash: hashToken(newRawToken), lastActivityAt: now },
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
        value: {
          accessToken,
          refreshToken: `${session.id}.${newRawToken}`,
          user: toUserSession(session.user),
        },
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
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(TOKEN_COOKIE_NAME)?.value;
  const payload = accessToken ? await verifyToken(accessToken) : null;
  if (payload) return payload.sessionId;

  const refreshToken = cookieStore.get(REFRESH_COOKIE_NAME)?.value;
  const session = refreshToken ? await findSessionByRefreshToken(refreshToken) : null;
  if (!session) return null;

  if (isSessionExpired(session)) {
    await db.authSession.deleteMany({ where: { id: session.id } });
    return null;
  }
  return session.id;
}

export async function revokeAllUserSessions(
  userId: string
): Promise<void> {
  await db.$transaction(async (tx) => {
    await tx.authSession.deleteMany({
      where: { userId },
    });

    await tx.usedRefreshToken.deleteMany({
      where: { userId },
    });
  });
}


export async function revokeOtherUserSessions(
  userId: string,
  exceptSessionId?: string
): Promise<void> {
  await db.$transaction(async (tx) => {
    await tx.authSession.deleteMany({
      where: {
        userId,
        ...(exceptSessionId
          ? { id: { not: exceptSessionId } }
          : {}),
      },
    });
  });
}



export async function revokeCurrentAuthSession(): Promise<void> {
  const cookieStore = await cookies();

  try {
    const token = cookieStore.get(TOKEN_COOKIE_NAME)?.value;
    const payload = token ? await verifyToken(token) : null;

    if (payload?.sessionId) {
      await db.authSession.deleteMany({
        where: {
          id: payload.sessionId,
        },
      });

      return;
    }

    const refreshToken = cookieStore.get(REFRESH_COOKIE_NAME)?.value;

    if (!refreshToken) {
      return;
    }

    const session = await findSessionByRefreshToken(refreshToken);
    if (session) {
      await db.authSession.deleteMany({ where: { id: session.id } });
    }
  } finally {
    await clearAuthCookies();
  }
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

/**
 * Call from route handlers only: it may renew the session, which sets cookies.
 * Returns null when no one is signed in, and throws AuthUnavailableError when that cannot be checked.
 */
/** The signed-in user, if any. Also tells the request's log context whose request this is. */
export async function getCurrentUser(): Promise<UserSession | null> {
  const user = await resolveCurrentUser();
  setRequestUser(user?.id);
  return user;
}

async function resolveCurrentUser(): Promise<UserSession | null> {
  try {
    const cookieStore = await cookies();
    const now = new Date();

    const token = cookieStore.get(TOKEN_COOKIE_NAME)?.value;
    const payload = token ? await verifyToken(token) : null;

    if (!payload) {
      // The access cookie lives 15 minutes; an active session outlives it.
      const refreshToken = cookieStore.get(REFRESH_COOKIE_NAME)?.value;
      return refreshToken ? await renewCurrentUser(refreshToken) : null;
    }

    const session = await db.authSession.findUnique({
      where: { id: payload.sessionId },
      include: { user: true },
    });

    if (!session || session.userId !== payload.userId) {
      return null;
    }

    const absoluteExpired =
      now.getTime() - session.createdAt.getTime() >=
      SESSION_ABSOLUTE_TIMEOUT_MS;

    const idleCutoff = new Date(
      now.getTime() - SESSION_IDLE_TIMEOUT_MS
    );

    const idleExpired = session.lastActivityAt <= idleCutoff;

    if (absoluteExpired || idleExpired) {
      await db.authSession.deleteMany({
        where: {
          id: session.id,
          ...(absoluteExpired
            ? {}
            : { lastActivityAt: { lte: idleCutoff } }),
        },
      });

      // Clear cookies only if the session was actually removed,
      // or if the current request independently establishes expiry.
      await clearAuthCookies();
      return null;
    }

    const activityCutoff = new Date(now.getTime() - ACTIVITY_WRITE_INTERVAL_MS);

    if (session.lastActivityAt <= activityCutoff) {
      await db.authSession.updateMany({
        where: {
          id: session.id,
          userId: payload.userId,
          lastActivityAt: { lte: activityCutoff },
        },
        data: { lastActivityAt: now },
      });
    }

    return toUserSession(session.user);
  } catch (error) {
    logger.error('Error fetching current user', { error });
    throw new AuthUnavailableError({ cause: error });
  }
}

