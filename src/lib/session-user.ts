import type { NextResponse } from 'next/server';
import { getCurrentUser, type UserSession } from '@/lib/auth';
import { unexpectedErrorResponse } from '@/lib/api-response';

export type SessionCheck =
  | { ok: true; user: UserSession | null }
  | { ok: false; response: NextResponse };

/**
 * The signed-in user, for routes that answer errors themselves. When the session cannot be checked it
 * returns the 503 to send, rather than letting the error escape as a bare 500.
 */
export async function checkSession(requestId?: string): Promise<SessionCheck> {
  try {
    return { ok: true, user: await getCurrentUser() };
  } catch (error) {
    return { ok: false, response: unexpectedErrorResponse(error, 'Internal server error', requestId) };
  }
}
