import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { randomInt, createHash } from 'crypto';
import { db } from '@/lib/db';
import {
  hashPassword,
  verifyPassword,
  signToken,
  setAuthCookie,
  createAuthSession,
  setAuthCookies,
  refreshSession,
  revokeCurrentAuthSession,
  getCurrentUser,
  getCurrentSessionId,
  revokeAllUserSessions,
  revokeOtherUserSessions,
} from '@/lib/auth';
import {
  TOKEN_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
} from '@/lib/session-constants';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { INITIAL_DEMO_NOTES } from '@/lib/demo-notes';
import { sendPasswordResetEmail } from '@/lib/email';
import { logger } from '@/lib/logger';
import { createErrorResponse } from '@/lib/api-response';

// ─── Zod Schemas ─────────────────────────────────────────────────────────────

const RegisterSchema = z.object({
  email: z.string().email('Invalid email format').max(254),
  password: z.string().min(6, 'Password must be at least 6 characters').max(128),
  name: z.string().max(100).optional(),
});

const LoginSchema = z.object({
  email: z.string().email('Invalid email format').max(254),
  password: z.string().min(1, 'Password is required').max(128),
});

const ChangePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z.string().min(6, 'New password must be at least 6 characters').max(128),
});

const ForgotPasswordSchema = z.object({
  email: z.string().email('Invalid email format').max(254),
});

const ResetPasswordSchema = z.object({
  email: z.string().email('Invalid email format').max(254),
  code: z.string().length(6, 'Reset code must be exactly 6 digits'),
  newPassword: z.string().min(6, 'New password must be at least 6 characters').max(128),
});

const UpdateSettingsSchema = z.object({
  colorTheme: z.string().max(20).optional(),
  fontTheme: z.string().max(20).optional(),
});


export async function GET() {
  const cookieStore = await cookies();
  const hadAuthCookie = Boolean(
    cookieStore.get(TOKEN_COOKIE_NAME)?.value ||
    cookieStore.get(REFRESH_COOKIE_NAME)?.value
  );
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ user: null, sessionExpired: hadAuthCookie }, { status: 200 });
  }
  return NextResponse.json({ user, sessionExpired: false }, { status: 200 });
}

export async function POST(req: Request) {
  const requestId = req.headers.get('x-request-id') || undefined;
  const log = logger.child({ module: 'api/auth', requestId });

  try {
    const body = await req.json();
    const { action } = body;

    // Rate-limit sensitive auth actions: max 10 requests per minute per IP
    const sensitiveActions = ['login', 'register', 'forgot-password', 'reset-password', 'refresh'];
    if (sensitiveActions.includes(action)) {
      const ip = getClientIp(req);
      const allowed = await checkRateLimit(`${ip}:${action}`, { limit: 10, windowMs: 60_000 });
      if (!allowed) {
        log.warn('Auth rate limit triggered', { action });
        return createErrorResponse(
          'Too many requests. Please wait a moment and try again.',
          429,
          requestId
        );
      }
    }

    // 1. REGISTER
    if (action === 'register') {
      const parsed = RegisterSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
      }
      const { email, password, name } = parsed.data;

      const existingUser = await db.user.findUnique({
        where: { email: email.toLowerCase().trim() },
      });

      if (existingUser) {
        return NextResponse.json(
          { error: 'An account with this email already exists.' },
          { status: 400 }
        );
      }

      const passwordHash = await hashPassword(password);
      const user = await db.user.create({
        data: {
          email: email.toLowerCase().trim(),
          passwordHash,
          name: name?.trim() || null,
        },
      });

      // Migrate any guest notes to the newly created account, or seed demo notes if none exist
      const guestId = (await cookies()).get('guest_token')?.value;
      let hasMigratedNotes = false;
      if (guestId) {
        const guestNotesCount = await db.note.count({ where: { guestId, userId: null } });
        if (guestNotesCount > 0) {
          await db.note.updateMany({
            where: { guestId, userId: null },
            data: { userId: user.id, guestId: null },
          });
          hasMigratedNotes = true;
        }
      }

      if (!hasMigratedNotes) {
        // Seed starter notes for the new user account without prior guest notes
        for (const demoNote of INITIAL_DEMO_NOTES) {
          await db.note.create({
            data: {
              userId: user.id,
              title: demoNote.title,
              content: demoNote.content,
              tags: JSON.stringify(demoNote.tags),
              isArchived: demoNote.isArchived,
            },
          });
        }
      }

      const { accessToken, refreshToken } = await createAuthSession({ userId: user.id, email: user.email });
      await setAuthCookies(accessToken, refreshToken);

      return NextResponse.json({
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          fontTheme: user.fontTheme,
          colorTheme: user.colorTheme,
        },
      });
    }

    // 2. LOGIN
    if (action === 'login') {
      const parsed = LoginSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
      }
      const { email, password } = parsed.data;

      const user = await db.user.findUnique({
        where: { email: email.toLowerCase().trim() },
      });

      if (!user) {
        return NextResponse.json(
          { error: 'Invalid email or password.' },
          { status: 401 }
        );
      }

      const isMatch = user.passwordHash
        ? await verifyPassword(password, user.passwordHash)
        : false;
      if (!isMatch) {
        return NextResponse.json(
          { error: 'Invalid email or password.' },
          { status: 401 }
        );
      }

      // Migrate any notes created in this guest session to the authenticated user account
      const guestId = (await cookies()).get('guest_token')?.value;
      if (guestId) {
        await db.note.updateMany({
          where: { guestId, userId: null },
          data: { userId: user.id, guestId: null },
        });
      }

      const { accessToken, refreshToken } = await createAuthSession({ userId: user.id, email: user.email });
      await setAuthCookies(accessToken, refreshToken);

      return NextResponse.json({
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          fontTheme: user.fontTheme,
          colorTheme: user.colorTheme,
        },
      });
    }

    // REFRESH TOKEN (Rotation & Reuse Detection)
    if (action === 'refresh') {
      const cookieStore = await cookies();
      const token = cookieStore.get(REFRESH_COOKIE_NAME)?.value;
      if (!token) {
        return NextResponse.json({ error: 'Missing refresh token' }, { status: 401 });
      }

      const result = await refreshSession(token);
      if (result.kind === 'concurrent') {
        return NextResponse.json(
          { error: 'Session was just refreshed by another request' },
          { status: 409 }
        );
      }
      if (result.kind !== 'success') {
        return NextResponse.json(
          { error: 'Invalid, expired, or reused refresh token' },
          { status: 401 }
        );
      }

      const rotated = result.value;
      await setAuthCookies(rotated.accessToken, rotated.refreshToken);

      return NextResponse.json({
        user: {
          id: rotated.user.id,
          email: rotated.user.email,
          name: rotated.user.name,
          fontTheme: rotated.user.fontTheme,
          colorTheme: rotated.user.colorTheme,
        },
      });
    }

    // 3. LOGOUT
    if (action === 'logout') {
      await revokeCurrentAuthSession();
      return NextResponse.json({ success: true });
    }

    if (action === 'session-activity') {
      const currentUser = await getCurrentUser();
      if (!currentUser) {
        return NextResponse.json({ error: 'Session expired' }, { status: 401 });
      }
      return NextResponse.json({ success: true });
    }

    // 4. CHANGE PASSWORD
    if (action === 'change-password') {
      const currentUser = await getCurrentUser();
      if (!currentUser) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
      }
      const parsed = ChangePasswordSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
      }
      const { currentPassword, newPassword } = parsed.data;

      const user = await db.user.findUnique({ where: { id: currentUser.id } });
      if (!user) {
        return NextResponse.json({ error: 'User not found' }, { status: 404 });
      }

      const isMatch = user.passwordHash
        ? await verifyPassword(currentPassword, user.passwordHash)
        : false;
      if (!isMatch) {
        return NextResponse.json(
          { error: 'Current password is incorrect.' },
          { status: 400 }
        );
      }

      const newHash = await hashPassword(newPassword);
      await db.user.update({
        where: { id: user.id },
        data: { passwordHash: newHash },
      });

      // Invalidate all other active sessions for this user except the current one
      const currentSessionId = await getCurrentSessionId();
      await revokeOtherUserSessions(user.id, currentSessionId || undefined);

      return NextResponse.json({ message: 'Password updated successfully!' });
    }

    // 5. FORGOT PASSWORD (Generate Reset Token)
    if (action === 'forgot-password') {
      const parsed = ForgotPasswordSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
      }
      const { email } = parsed.data;
      const normalizedEmail = email.toLowerCase().trim();
      const user = await db.user.findUnique({
        where: { email: normalizedEmail },
      });

      if (!user) {
        // Return generic message to prevent account enumeration
        return NextResponse.json({
          message: 'If an account exists with this email, a reset code was generated.',
        });
      }

      // Invalidate any existing active tokens for this user to ensure single-use
      await db.passwordResetToken.deleteMany({
        where: { email: normalizedEmail },
      });

      const token = randomInt(100000, 999999).toString(); // Cryptographically secure 6-digit PIN code
      const expiresAt = new Date(Date.now() + 1000 * 60 * 10); // 10 minutes validity
      const hashedToken = createHash('sha256').update(token).digest('hex');

      await db.passwordResetToken.create({
        data: {
          email: user.email,
          token: hashedToken,
          expiresAt,
          userId: user.id,
        },
      });

      const sendResult = await sendPasswordResetEmail(user.email, token);
      if (!sendResult.success && process.env.NODE_ENV === 'production') {
        return NextResponse.json(
          { error: sendResult.error || 'Could not send reset email. Please try again later.' },
          { status: 503 }
        );
      }

      return NextResponse.json({
        message: 'If an account exists with this email, a reset code has been sent.',
      });
    }

    // 6. RESET PASSWORD (Validate Code & Update Password)
    if (action === 'reset-password') {
      const parsed = ResetPasswordSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
      }
      const { email, code, newPassword } = parsed.data;
      const normalizedEmail = email.toLowerCase().trim();

      // Per-email verification attempt throttling: max 5 verification attempts per 10 minutes
      const canAttempt = await checkRateLimit(`reset-attempt:${normalizedEmail}`, {
        limit: 5,
        windowMs: 600_000,
      });

      if (!canAttempt) {
        return NextResponse.json(
          { error: 'Too many verification attempts for this email. Please request a new code.' },
          { status: 429 }
        );
      }

      const hashedInput = createHash('sha256').update(code.trim()).digest('hex');

      const resetRecord = await db.passwordResetToken.findFirst({
        where: {
          email: normalizedEmail,
          token: hashedInput,
          expiresAt: { gt: new Date() },
        },
      });

      if (!resetRecord) {
        return NextResponse.json(
          { error: 'Invalid or expired password reset code.' },
          { status: 400 }
        );
      }

      const newHash = await hashPassword(newPassword);
      const updatedUser = await db.user.update({
        where: { email: normalizedEmail },
        data: { passwordHash: newHash },
      });

      // Cleanup token immediately after successful reset
      await db.passwordResetToken.delete({ where: { id: resetRecord.id } });

      // Invalidate all existing sessions across all devices
      await revokeAllUserSessions(updatedUser.id);

      return NextResponse.json({
        message: 'Password reset successfully! You can now log in.',
      });
    }

    // 7. UPDATE THEME SETTINGS
    if (action === 'update-settings') {
      const currentUser = await getCurrentUser();
      const parsed = UpdateSettingsSchema.safeParse(body);
      const { colorTheme, fontTheme } = parsed.success ? parsed.data : body;

      if (currentUser) {
        await db.user.update({
          where: { id: currentUser.id },
          data: {
            colorTheme: colorTheme || currentUser.colorTheme,
            fontTheme: fontTheme || currentUser.fontTheme,
          },
        });
      }

      return NextResponse.json({ success: true, colorTheme, fontTheme });
    }

    return createErrorResponse('Invalid action', 400, requestId);
  } catch (error) {
    log.error('Auth API Error', error);
    return createErrorResponse('Internal server error', 500, requestId);
  }
}
