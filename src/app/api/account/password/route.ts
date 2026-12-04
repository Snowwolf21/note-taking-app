import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import {
  getCurrentSessionId,
  getCurrentUser,
  hashPassword,
  revokeOtherUserSessions,
  verifyPassword,
} from '@/lib/auth';
import { apiRoute } from '@/lib/api-handler';
import { sendPasswordChangedEmail } from '@/lib/email';
import { newPasswordSchema } from '@/lib/password-policy';
import { createErrorResponse } from '@/lib/api-response';

const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: newPasswordSchema,
});

/** Changes the password of the signed-in user and signs out their other devices. */
export const PUT = apiRoute({ name: 'account/password', readBody: true }, async ({ body, requestId, log }) => {
  const currentUser = await getCurrentUser();
  if (!currentUser) return createErrorResponse('Unauthorized', 401, requestId);
  const parsed = ChangePasswordSchema.safeParse(body);
  if (!parsed.success) return createErrorResponse(parsed.error.issues[0].message, 400, requestId);
  const { currentPassword, newPassword } = parsed.data;

  const user = await db.user.findUnique({ where: { id: currentUser.id } });
  if (!user) return createErrorResponse('User not found', 404, requestId);
  const isMatch = user.passwordHash ? await verifyPassword(currentPassword, user.passwordHash) : false;
  if (!isMatch) return createErrorResponse('Current password is incorrect.', 400, requestId);

  await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(newPassword) } });
  await revokeOtherUserSessions(user.id, (await getCurrentSessionId()) || undefined);
  // Tells the owner, in case it was not them: someone with a signed-in device and the old password.
  await sendPasswordChangedEmail(user.email, { reason: 'changed', at: new Date() })
    .catch((error) => log.error('Password change notice failed', error));
  return NextResponse.json({ message: 'Password updated successfully!' });
});
