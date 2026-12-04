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
import { createErrorResponse } from '@/lib/api-response';

const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(6, 'New password must be at least 6 characters').max(128),
});

/** Changes the password of the signed-in user and signs out their other devices. */
export const PUT = apiRoute({ name: 'account/password', readBody: true }, async ({ body, requestId }) => {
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
  return NextResponse.json({ message: 'Password updated successfully!' });
});
