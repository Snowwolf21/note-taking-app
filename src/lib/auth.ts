import bcrypt from 'bcryptjs';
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
} from './session-constants';
import { logger } from './logger';


type RotationSuccess = {
  accessToken: string;
  refreshToken: string;
  user: UserSession;
};

type RotationResult =
  | { kind: "success"; value: RotationSuccess }
  | { kind: "invalid" }
  | { kind: "reused"; familyId: string; userId: string }
  | {
      kind: "race";
      sessionId: string;
      familyId: string;
      userId: string;
    };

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
      maxAge: 60 * 60 * 24 * 30, // 1 month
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


async function revokeTokenFamily(
  familyId: string,
  userId: string
): Promise<void> {
  await db.$transaction(async (tx: Prisma.TransactionClient) => {
    await tx.authSession.deleteMany({
      where: { familyId },
    });

    // Keep used-token records until their expiry so reuse
    // remains detectable and auditable.
  });

  logger.warn("Refresh token reuse detected; token family revoked", {
    familyId,
    userId,
  });
}

export async function rotateRefreshToken(
  refreshToken: string
): Promise<RotationSuccess | null> {
  const parts = refreshToken.split(".");

  if (parts.length !== 2) return null;

  const [sessionId, rawToken] = parts;

  if (!sessionId || !rawToken) return null;

  const incomingHash = hashToken(rawToken);
  const newRawToken = randomBytes(32).toString("hex");
  const newHash = hashToken(newRawToken);
  const now = new Date();

  const result: RotationResult = await db.$transaction(
    async (tx: Prisma.TransactionClient): Promise<RotationResult> => {
      // 1. Has this token already been consumed?
      const usedToken = await tx.usedRefreshToken.findUnique({
        where: { tokenHash: incomingHash },
      });

      if (usedToken) {
        await tx.authSession.deleteMany({
          where: { familyId: usedToken.familyId },
        });

        return {
          kind: "reused",
          familyId: usedToken.familyId,
          userId: usedToken.userId,
        };
      }

      // 2. Find the current session.
      const session = await tx.authSession.findUnique({
        where: { id: sessionId },
        include: { user: true },
      });

      if (!session || !session.refreshTokenHash) {
        return { kind: "invalid" };
      }

      // 3. Validate absolute and idle expiration.
      const absoluteExpired =
        now.getTime() - session.createdAt.getTime() >=
        SESSION_ABSOLUTE_TIMEOUT_MS;

      const idleExpired =
        now.getTime() - session.lastActivityAt.getTime() >=
        SESSION_IDLE_TIMEOUT_MS;

      if (absoluteExpired || idleExpired) {
        await tx.authSession.deleteMany({
          where: { id: session.id },
        });

        return { kind: "invalid" };
      }

      //  Sign before consuming the old token, so a signing
      // failure rolls back without consuming the session token.
      const accessToken = await signAccessToken({
        userId: session.user.id,
        email: session.user.email,
        sessionId: session.id,
      });

      //  Compare-and-swap: only one request can change this
      // session from the old hash to the new hash.
      const updated = await tx.authSession.updateMany({
        where: {
          id: session.id,
          refreshTokenHash: incomingHash,
        },
        data: {
          refreshTokenHash: newHash,
          lastActivityAt: now,
        },
      });

      if (updated.count !== 1) {
        return {
          kind: "race",
          sessionId: session.id,
          familyId: session.familyId,
          userId: session.userId,
        };
      }

      //  Record the consumed token in the same transaction.
      // If this insert fails, the session update rolls back too.
      await tx.usedRefreshToken.create({
        data: {
          tokenHash: incomingHash,
          familyId: session.familyId,
          userId: session.userId,
          expiresAt: new Date(
            now.getTime() +
              REFRESH_TOKEN_MAX_AGE_SECONDS * 1000
          ),
        },
      });

      //  Return the newly rotated credentials.
      return {
        kind: "success",
        value: {
          accessToken,
          refreshToken: `${session.id}.${newRawToken}`,
          user: session.user,
        },
      };
    }
  );

  if (result.kind === "success") {
    return result.value;
  }

  if (result.kind === "reused") {
    logger.warn("Previously used refresh token presented", {
      familyId: result.familyId,
      userId: result.userId,
    });

    return null;
  }

  if (result.kind === "race") {
    
    const consumed = await db.usedRefreshToken.findUnique({
      where: { tokenHash: incomingHash },
    });

    if (consumed) {
      await revokeTokenFamily(
        consumed.familyId,
        consumed.userId
      );
    }
    return null;
  }
  return null;
}

export async function getCurrentSessionId(): Promise<string | null> {
  const cookieStore = await cookies();
  const now = new Date();
  const accessToken = cookieStore.get(TOKEN_COOKIE_NAME)?.value;
    if (accessToken) {
      const payload = await verifyToken(accessToken)
      if (payload?.sessionId) return payload.sessionId;
    }
  

  const refreshToken = cookieStore.get(REFRESH_COOKIE_NAME)?.value;
  if (!refreshToken) {
    return null;
  }  const [sessionId, rawToken, ...extraParts] = refreshToken.split('.');

  if (!sessionId || !rawToken || extraParts.length > 0) {
    return null;
  }

  const session = await db.authSession.findUnique({
    where: { id: sessionId },
    select: {
      id: true,
      refreshTokenHash: true,
      createdAt: true,
      lastActivityAt: true,
    },
  });

  if (!session?.refreshTokenHash) {
    return null;
  }

  if (hashToken(rawToken) !== session.refreshTokenHash) {
    return null;
  }

 // 3. Validate absolute and idle expiration.
      const absoluteExpired =
        now.getTime() - session.createdAt.getTime() >=
        SESSION_ABSOLUTE_TIMEOUT_MS;

      const idleExpired =
        now.getTime() - session.lastActivityAt.getTime() >=
        SESSION_IDLE_TIMEOUT_MS;

      if (absoluteExpired || idleExpired) {
        await db.authSession.delete({
          where: { id: session.id },
        });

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

    const [sessionId, rawToken, ...extraParts] = refreshToken.split('.');

    if (!sessionId || !rawToken || extraParts.length > 0) {
      return;
    }

    const session = await db.authSession.findUnique({
      where: { id: sessionId },
      select: {
        id: true,
        refreshTokenHash: true,
      },
    });

    if (
      session?.refreshTokenHash &&
      hashToken(rawToken) === session.refreshTokenHash
    ) {
      await db.authSession.deleteMany({
        where: { id: session.id },
      });
    }
  } finally {
    await clearAuthCookies();
  }
}



export async function getCurrentUser(): Promise<UserSession | null> {
  try {
    const cookieStore = await cookies();
    const now = new Date();

    const token = cookieStore.get(TOKEN_COOKIE_NAME)?.value;
    const payload = token ? await verifyToken(token) : null;

    if (!payload?.userId || !payload.sessionId) {
      return null;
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

    const activityThrottleMs = 5 * 60 * 1000;
    const activityCutoff = new Date(
      now.getTime() - activityThrottleMs
    );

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

    return session.user;
  } catch (error) {
    logger.error('Error fetching current user', {error});
    return null;
  }
}

