import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { DEFAULT_COLOR_THEME } from '@/lib/themes';
import { createAuthSession, hashPassword, setAuthCookies } from '@/lib/auth';
import { EMAIL_LIMITS } from '@/lib/email-budget';
import { apiRoute } from '@/lib/api-handler';
import { newPasswordSchema } from '@/lib/password-policy';
import { createErrorResponse } from '@/lib/api-response';
import { claimGuestNotes, issueEmailVerificationCode, seedDemoNotes, toAuthUser } from '@/server/auth/account';

const RegisterSchema = z.object({
  email: z.string().email('Invalid email format').max(254),
  password: newPasswordSchema,
  name: z.string().max(100).optional(),
});

/** Creates an account and signs it in. Guest notes move into it; without any, it starts with the demo notes. */
// Each registration emails a code to an address of the caller's choosing, so it shares the daily email limit.
export const POST = apiRoute({ name: 'register', readBody: true, rateLimitPerMinute: 10, dailyLimit: { bucket: 'email', limit: EMAIL_LIMITS.triggersPerAddressPerDay } }, async ({ body, requestId, log }) => {
  const parsed = RegisterSchema.safeParse(body);
  if (!parsed.success) return createErrorResponse(parsed.error.issues[0].message, 400, requestId);
  const { password, name } = parsed.data;
  const email = parsed.data.email.toLowerCase().trim();

  if (await db.user.findUnique({ where: { email }, select: { id: true } })) {
    return createErrorResponse('An account with this email already exists.', 409, requestId);
  }

  const user = await db.user.create({
    data: { email, passwordHash: await hashPassword(password), name: name?.trim() || null, colorTheme: DEFAULT_COLOR_THEME },
  });
  if ((await claimGuestNotes(user.id)) === 0) await seedDemoNotes(user.id);

  const { accessToken, refreshToken } = await createAuthSession({ userId: user.id, email: user.email });
  await setAuthCookies(accessToken, refreshToken);
  // Best effort: the account works without it, and the code can be sent again from the account menu.
  await issueEmailVerificationCode(user).catch((error) => log.error('Verification email failed', error));
  return NextResponse.json({ user: toAuthUser(user) });
});
