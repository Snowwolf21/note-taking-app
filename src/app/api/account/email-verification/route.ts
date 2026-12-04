import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { checkRateLimit } from '@/lib/rate-limit';
import { apiRoute } from '@/lib/api-handler';
import { createErrorResponse } from '@/lib/api-response';
import { issueEmailVerificationCode } from '@/server/auth/account';

/** Emails the signed-in user a new code that proves they own their address. */
export const POST = apiRoute({ name: 'account/email-verification', rateLimitPerMinute: 10 }, async ({ requestId }) => {
  const user = await getCurrentUser();
  if (!user) return createErrorResponse('Unauthorized', 401, requestId);
  if (user.emailVerified) return NextResponse.json({ message: 'Your email is already verified.', user });

  // Each send is an email to the address on file: 3 per account per 15 minutes.
  if (!(await checkRateLimit(`verify-send:${user.id}`, { limit: 3, windowMs: 15 * 60_000 }))) {
    return createErrorResponse('Too many codes requested. Please wait a few minutes and try again.', 429, requestId);
  }
  await issueEmailVerificationCode(user);
  return NextResponse.json({ message: `We sent a code to ${user.email}.` });
});
