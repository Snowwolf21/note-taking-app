import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentUser } from '@/lib/auth';
import { checkRateLimit } from '@/lib/rate-limit';
import { apiRoute } from '@/lib/api-handler';
import { createErrorResponse } from '@/lib/api-response';
import { confirmEmailVerificationCode } from '@/server/auth/account';

const ConfirmSchema = z.object({ code: z.string().trim().regex(/^\d{6}$/, 'The code is 6 digits.') });

/** Marks the signed-in user's email verified when the code matches. */
export const POST = apiRoute({ name: 'account/email-verification/confirm', readBody: true, rateLimitPerMinute: 10 }, async ({ body, requestId }) => {
  const user = await getCurrentUser();
  if (!user) return createErrorResponse('Unauthorized', 401, requestId);
  const parsed = ConfirmSchema.safeParse(body);
  if (!parsed.success) return createErrorResponse(parsed.error.issues[0].message, 400, requestId);
  if (user.emailVerified) return NextResponse.json({ user });

  // A 6-digit code must not be guessable: 5 tries per account per 10 minutes.
  if (!(await checkRateLimit(`verify-attempt:${user.id}`, { limit: 5, windowMs: 600_000 }))) {
    return createErrorResponse('Too many attempts. Please request a new code.', 429, requestId);
  }
  if (!(await confirmEmailVerificationCode(user.id, parsed.data.code))) {
    return createErrorResponse('Invalid or expired verification code.', 400, requestId);
  }
  return NextResponse.json({ user: { ...user, emailVerified: true } });
});
