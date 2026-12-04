import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { refreshSession, setAuthCookies } from '@/lib/auth';
import { apiRoute } from '@/lib/api-handler';
import { createErrorResponse } from '@/lib/api-response';
import { REFRESH_COOKIE_NAME } from '@/lib/session-constants';
import { toAuthUser } from '@/server/auth/account';

/** Swaps the refresh cookie for new credentials. A reused refresh token ends its whole session family. */
export const POST = apiRoute({ name: 'refresh', rateLimitPerMinute: 10 }, async ({ requestId }) => {
  const token = (await cookies()).get(REFRESH_COOKIE_NAME)?.value;
  if (!token) return createErrorResponse('Missing refresh token', 401, requestId);

  const result = await refreshSession(token);
  if (result.kind === 'concurrent') {
    return createErrorResponse('Session was just refreshed by another request', 409, requestId);
  }
  if (result.kind !== 'success') {
    return createErrorResponse('Invalid, expired, or reused refresh token', 401, requestId);
  }

  await setAuthCookies(result.value.accessToken, result.value.refreshToken);
  return NextResponse.json({ user: toAuthUser(result.value.user) });
});
