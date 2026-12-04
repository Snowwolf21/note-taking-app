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
import { createErrorResponse } from '@/lib/api-response';
import { REFRESH_COOKIE_NAME, TOKEN_COOKIE_NAME } from '@/lib/session-constants';
import { claimGuestNotes, toAuthUser } from '@/server/auth/account';

let dummyPasswordHash: Promise<string> | undefined;
/** A hash of a random password, made once, with the same cost as real ones. */
function getDummyPasswordHash(): Promise<string> {
  dummyPasswordHash ??= hashPassword(randomBytes(16).toString('hex'));
  return dummyPasswordHash;
}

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
  const { email, password } = parsed.data;

  const user = await db.user.findUnique({ where: { email: email.toLowerCase().trim() } });
  // Always check a hash, so an unknown email takes as long to reject as a wrong password.
  const isMatch = await verifyPassword(password, user?.passwordHash || (await getDummyPasswordHash()));
  if (!user?.passwordHash || !isMatch) return createErrorResponse('Invalid email or password.', 401, requestId);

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
