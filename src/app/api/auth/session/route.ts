import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { db } from '@/lib/db';
import {
  createAuthSession,
  getCurrentUser,
  hashPassword,
  revokeCurrentAuthSession,
  setAuthCookies,
  verifyPassword,
} from '@/lib/auth';
import { apiRoute } from '@/lib/api-handler';
import { checkRateLimit } from '@/lib/rate-limit';
import { createErrorResponse } from '@/lib/api-response';
import { REFRESH_COOKIE_NAME, TOKEN_COOKIE_NAME } from '@/lib/session-constants';
import { claimGuestNotes, toAuthUser } from '@/server/auth/account';

let dummyPasswordHash: Promise<string> | undefined;
/** A hash of a random password, made once, with the same cost as real ones. */
function getDummyPasswordHash(): Promise<string> {
  dummyPasswordHash ??= hashPassword(randomBytes(16).toString('hex'));
  return dummyPasswordHash;
}

/** Wrong passwords allowed per email before sign-in to it pauses, whichever IPs they come from. */
const FAILED_LOGIN_LIMIT = { limit: 10, windowMs: 15 * 60_000 };

const LoginSchema = z.object({
  email: z.string().email('Invalid email format').max(254),
  password: z.string().min(1, 'Password is required').max(128),
});

/** Who is signed in. `sessionExpired` says a session existed but has ended. */
export const GET = apiRoute({ name: 'auth/session' }, async () => {
  const cookieStore = await cookies();
  const hadAuthCookie = Boolean(
    cookieStore.get(TOKEN_COOKIE_NAME)?.value ||
    cookieStore.get(REFRESH_COOKIE_NAME)?.value
  );
  const user = await getCurrentUser();
  return NextResponse.json(user ? { user, sessionExpired: false } : { user: null, sessionExpired: hadAuthCookie });
});

/** Signs in with an email and password. */
export const POST = apiRoute({ name: 'login', readBody: true, rateLimitPerMinute: 10 }, async ({ body, requestId }) => {
  const parsed = LoginSchema.safeParse(body);
  if (!parsed.success) return createErrorResponse(parsed.error.issues[0].message, 400, requestId);
  const { password } = parsed.data;
  const email = parsed.data.email.toLowerCase().trim();

  // Checked for every email, known or not, so the answer reveals nothing about which accounts exist.
  const failures = `login-failures:${email}`;
  if (!(await checkRateLimit(failures, { ...FAILED_LOGIN_LIMIT, peek: true }))) {
    const response = createErrorResponse('Too many failed sign-in attempts for this email. Please wait 15 minutes or reset your password.', 429, requestId);
    response.headers.set('Retry-After', '900');
    return response;
  }

  const user = await db.user.findUnique({ where: { email } });
  // Always check a hash, so an unknown email takes as long to reject as a wrong password.
  const isMatch = await verifyPassword(password, user?.passwordHash || (await getDummyPasswordHash()));
  if (!user?.passwordHash || !isMatch) {
    await checkRateLimit(failures, FAILED_LOGIN_LIMIT);
    return createErrorResponse('Invalid email or password.', 401, requestId);
  }

  await claimGuestNotes(user.id);
  const { accessToken, refreshToken } = await createAuthSession({ userId: user.id, email: user.email });
  await setAuthCookies(accessToken, refreshToken);
  return NextResponse.json({ user: toAuthUser(user) });
});

/** Signs out: ends this session on the server and clears its cookies. */
export const DELETE = apiRoute({ name: 'logout' }, async () => {
  await revokeCurrentAuthSession();
  return NextResponse.json({ success: true });
});
