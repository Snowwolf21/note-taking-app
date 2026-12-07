import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import {
  ACCESS_TOKEN_MAX_AGE_SECONDS,
  GUEST_COOKIE_MAX_AGE_SECONDS,
  GUEST_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  REFRESH_TOKEN_MAX_AGE_SECONDS,
  TOKEN_COOKIE_NAME,
} from './session-constants';

/** Every auth cookie: unreadable by scripts, sent only over https in production. */
const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  maxAge,
});

export async function getOrCreateGuestId(): Promise<string> {
  const cookieStore = await cookies();
  let guestId = cookieStore.get(GUEST_COOKIE_NAME)?.value;
  if (!guestId) {
    guestId = `guest_${randomBytes(32).toString('base64url')}`;
    cookieStore.set(GUEST_COOKIE_NAME, guestId, cookieOptions(GUEST_COOKIE_MAX_AGE_SECONDS));
  }
  return guestId;
}

export async function setAuthCookies(accessToken: string, refreshToken: string) {
  const cookieStore = await cookies();
  cookieStore.set(TOKEN_COOKIE_NAME, accessToken, cookieOptions(ACCESS_TOKEN_MAX_AGE_SECONDS));
  cookieStore.set(REFRESH_COOKIE_NAME, refreshToken, cookieOptions(REFRESH_TOKEN_MAX_AGE_SECONDS));
}

export async function setAuthCookie(token: string) {
  (await cookies()).set(TOKEN_COOKIE_NAME, token, cookieOptions(ACCESS_TOKEN_MAX_AGE_SECONDS));
}

export async function clearAuthCookies() {
  try {
    const cookieStore = await cookies();
    cookieStore.set(TOKEN_COOKIE_NAME, '', cookieOptions(0));
    cookieStore.set(REFRESH_COOKIE_NAME, '', cookieOptions(0));
  } catch {
    // Outside a request (no cookie store) there is nothing to clear.
  }
}

/** The raw access and refresh cookies of the current request. */
export async function readAuthCookies() {
  const cookieStore = await cookies();
  return {
    accessToken: cookieStore.get(TOKEN_COOKIE_NAME)?.value,
    refreshToken: cookieStore.get(REFRESH_COOKIE_NAME)?.value,
  };
}
