import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import { randomBytes, randomUUID } from 'node:crypto';
import { cookies } from 'next/headers';
import { db } from './db';
import { SESSION_IDLE_TIMEOUT_MS } from './session-constants';
import { logger } from './logger';

const jwtSecretEnv = process.env.JWT_SECRET;
if (!jwtSecretEnv) {
  throw new Error(
    'FATAL: JWT_SECRET environment variable is not set. ' +
    'Add it to your .env.local file before starting the server.'
  );
}

const JWT_SECRET = new TextEncoder().encode(jwtSecretEnv);

const TOKEN_COOKIE_NAME = 'auth_token';
const GUEST_COOKIE_NAME = 'guest_token';
const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export interface UserSession {
  id: string;
  email: string;
  name?: string | null;
  fontTheme: string;
  colorTheme: string;
}

interface AuthTokenPayload {
  userId: string;
  email: string;
  sessionId: string;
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
      maxAge: 60 * 60 * 24 * 30, // 30 days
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

export async function signToken(payload: { userId: string; email: string }): Promise<string> {
  const sessionId = randomUUID();
  await db.authSession.create({ data: { id: sessionId, userId: payload.userId } });
  try {
    return await new SignJWT({ ...payload, sessionId })
      .setProtectedHeader({ alg: 'HS256' })
      .setIssuedAt()
      .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
      .sign(JWT_SECRET);
  } catch (error) {
    await db.authSession.delete({ where: { id: sessionId } });
    throw error;
  }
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

export async function setAuthCookie(token: string) {
  const cookieStore = await cookies();
  cookieStore.set(TOKEN_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

export async function getCurrentSessionId(): Promise<string | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(TOKEN_COOKIE_NAME)?.value;
  const payload = token ? await verifyToken(token) : null;
  return payload?.sessionId ?? null;
}

export async function revokeAllUserSessions(userId: string): Promise<void> {
  await db.authSession.deleteMany({ where: { userId } });
}

export async function revokeOtherUserSessions(userId: string, exceptSessionId?: string): Promise<void> {
  if (exceptSessionId) {
    await db.authSession.deleteMany({
      where: {
        userId,
        id: { not: exceptSessionId },
      },
    });
  } else {
    await revokeAllUserSessions(userId);
  }
}

export async function revokeCurrentAuthSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(TOKEN_COOKIE_NAME)?.value;
  const payload = token ? await verifyToken(token) : null;
  if (payload) {
    await db.authSession.deleteMany({
      where: { id: payload.sessionId, userId: payload.userId },
    });
  }
  cookieStore.set(TOKEN_COOKIE_NAME, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  });
}

export async function getCurrentUser(): Promise<UserSession | null> {
  try {
    const cookieStore = await cookies();

    const token = cookieStore.get(TOKEN_COOKIE_NAME)?.value;
    if (!token) return null;

    const payload = await verifyToken(token);
    if (!payload?.userId) return null;

    const now = new Date();
    const session = await db.authSession.findUnique({
      where: { id: payload.sessionId },
      include: { user: true },
    });
    if (!session || session.userId !== payload.userId) return null;

    if (now.getTime() - session.lastActivityAt.getTime() >= SESSION_IDLE_TIMEOUT_MS) {
      await db.authSession.deleteMany({
        where: {
          id: session.id,
          lastActivityAt: { lte: new Date(now.getTime() - SESSION_IDLE_TIMEOUT_MS) },
        },
      });
      return null;
    }

    // Throttle activity updates to once every 5 minutes to avoid write-lock contention on reads
    const SESSION_ACTIVITY_THROTTLE_MS = 5 * 60 * 1000;
    if (now.getTime() - session.lastActivityAt.getTime() >= SESSION_ACTIVITY_THROTTLE_MS) {
      await db.authSession.update({
        where: { id: session.id },
        data: { lastActivityAt: now },
      });
    }
    return session.user;
  } catch (error) {
    logger.error('Error fetching current user', error, { module: 'auth' });
    return null;
  }
}
