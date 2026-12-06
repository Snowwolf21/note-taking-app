import { NextResponse } from 'next/server';
import { createHash, randomInt } from 'node:crypto';
import { z } from 'zod';
import { db } from '@/lib/db';
import { sendPasswordResetEmail } from '@/lib/email';
import { apiRoute } from '@/lib/api-handler';
import { checkRateLimit } from '@/lib/rate-limit';
import { EMAIL_LIMITS, emailBudgetAvailable } from '@/lib/email-budget';
import { createErrorResponse } from '@/lib/api-response';

const ForgotPasswordSchema = z.object({
  email: z.string().email('Invalid email format').max(254),
});

const SENT = 'If an account exists with this email, a reset code has been sent.';

/** Emails a 6-digit reset code. The answer is the same whether or not the account exists. */
export const POST = apiRoute({ name: 'forgot-password', readBody: true, rateLimitPerMinute: 10, dailyLimit: { bucket: 'email', limit: EMAIL_LIMITS.triggersPerAddressPerDay } }, async ({ body, requestId }) => {
  const parsed = ForgotPasswordSchema.safeParse(body);
  if (!parsed.success) return createErrorResponse(parsed.error.issues[0].message, 400, requestId);
  const email = parsed.data.email.toLowerCase().trim();

  // Each request emails the address, whichever IPs ask: 3 per email per 15 minutes. Checked before the
  // lookup, so it answers the same for addresses with and without an account.
  if (!(await checkRateLimit(`reset-request:${email}`, { limit: 3, windowMs: 15 * 60_000 }))) {
    return createErrorResponse('Too many reset codes requested for this email. Please wait 15 minutes and try again.', 429, requestId);
  }

  // Also before the lookup: a used-up budget answers the same for every address.
  if (!(await emailBudgetAvailable())) {
    return createErrorResponse('Email is temporarily unavailable. Please try again later.', 503, requestId);
  }

  const user = await db.user.findUnique({ where: { email } });
  if (!user) return NextResponse.json({ message: SENT });

  // One code per email: a new request replaces the previous code, which then stops working.
  const code = randomInt(100000, 1000000).toString();
  const reset = {
    token: createHash('sha256').update(code).digest('hex'),
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    userId: user.id,
    createdAt: new Date(),
  };
  await db.passwordResetToken.upsert({
    where: { email: user.email },
    create: { email: user.email, ...reset },
    update: reset,
  });

  const sendResult = await sendPasswordResetEmail(user.email, code);
  // An address that has had its emails for today gets the usual answer: anything else would show it has an account.
  if (sendResult.refused === 'recipient') return NextResponse.json({ message: SENT });
  if (!sendResult.success && process.env.NODE_ENV === 'production') {
    return createErrorResponse(sendResult.error || 'Could not send reset email. Please try again later.', 503, requestId);
  }
  return NextResponse.json({ message: SENT });
});
