import { NextResponse } from 'next/server';
import { createHash, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { db } from '@/lib/db';
import { hashPassword, revokeAllUserSessions } from '@/lib/auth';
import { checkRateLimit } from '@/lib/rate-limit';
import { apiRoute } from '@/lib/api-handler';
import { sendPasswordChangedEmail } from '@/lib/email';
import { newPasswordSchema } from '@/lib/password-policy';
import { createErrorResponse } from '@/lib/api-response';

const ResetPasswordSchema = z.object({
  email: z.string().email('Invalid email format').max(254),
  code: z.string().length(6, 'Reset code must be exactly 6 digits'),
  newPassword: newPasswordSchema,
});

/** Sets a new password with an emailed code, then signs out every device. */
export const POST = apiRoute({ name: 'reset-password', readBody: true, rateLimitPerMinute: 10 }, async ({ body, requestId, log }) => {
  const parsed = ResetPasswordSchema.safeParse(body);
  if (!parsed.success) return createErrorResponse(parsed.error.issues[0].message, 400, requestId);
  const { code, newPassword } = parsed.data;
  const email = parsed.data.email.toLowerCase().trim();

  // A 6-digit code must not be guessable: 5 tries per email per 10 minutes.
  if (!(await checkRateLimit(`reset-attempt:${email}`, { limit: 5, windowMs: 600_000 }))) {
    return createErrorResponse('Too many verification attempts for this email. Please request a new code.', 429, requestId);
  }

  const resetRecord = await db.passwordResetToken.findUnique({ where: { email } });
  const codeMatches = resetRecord && resetRecord.expiresAt > new Date() &&
    timingSafeEqual(Buffer.from(resetRecord.token), Buffer.from(createHash('sha256').update(code.trim()).digest('hex')));
  if (!resetRecord || !codeMatches) return createErrorResponse('Invalid or expired password reset code.', 400, requestId);

  const updatedUser = await db.user.update({
    where: { email },
    // The code arrived at this address, which proves the owner receives its mail.
    data: { passwordHash: await hashPassword(newPassword), emailVerifiedAt: new Date() },
  });
  await db.passwordResetToken.delete({ where: { id: resetRecord.id } });
  await revokeAllUserSessions(updatedUser.id);
  await sendPasswordChangedEmail(updatedUser.email, { reason: 'reset', at: new Date() })
    .catch((error) => log.error('Password change notice failed', error));
  return NextResponse.json({ message: 'Password reset successfully! You can now log in.' });
});
