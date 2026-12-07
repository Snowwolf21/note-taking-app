import bcrypt from 'bcryptjs';
import { SignJWT, jwtVerify } from 'jose';
import { hash } from 'node:crypto';
import { ACCESS_TOKEN_MAX_AGE_SECONDS, SESSION_ABSOLUTE_TIMEOUT_MS, SESSION_IDLE_TIMEOUT_MS } from './session-constants';

/** Passwords, access tokens (JWT) and refresh-token parsing: everything that needs no database or cookies. */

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

export interface AuthTokenPayload {
  userId: string;
  email: string;
  sessionId: string;
}

/** Copies only the public fields, so the password hash can never reach a response. */
export function toUserSession(user: Omit<UserSession, 'emailVerified'> & { emailVerifiedAt?: Date | null }): UserSession {
  const { id, email, name, fontTheme, colorTheme } = user;
  return { id, email, name, fontTheme, colorTheme, emailVerified: Boolean(user.emailVerifiedAt) };
}

export function isSessionExpired(session: { createdAt: Date; lastActivityAt: Date }, now = Date.now()): boolean {
  return (
    now - session.createdAt.getTime() >= SESSION_ABSOLUTE_TIMEOUT_MS ||
    now - session.lastActivityAt.getTime() >= SESSION_IDLE_TIMEOUT_MS
  );
}

export function hashToken(token: string): string {
  return hash('sha256', token);
}

/** A refresh token is `<sessionId>.<random>`; only the random part's hash is stored. */
export function parseRefreshToken(token: string): { sessionId: string; tokenHash: string } | null {
  const [sessionId, rawToken, ...extraParts] = token.split('.');
  if (!sessionId || !rawToken || extraParts.length > 0) return null;
  return { sessionId, tokenHash: hashToken(rawToken) };
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function signAccessToken(payload: AuthTokenPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_MAX_AGE_SECONDS}s`)
    .sign(JWT_SECRET);
}

export async function verifyToken(token: string): Promise<AuthTokenPayload | null> {
  try {
    const { userId, email, sessionId } = (await jwtVerify(token, JWT_SECRET)).payload;
    if (typeof userId !== 'string' || typeof email !== 'string' || typeof sessionId !== 'string') return null;
    return { userId, email, sessionId };
  } catch {
    return null;
  }
}
