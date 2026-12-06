import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import type { User } from '@prisma/client';
import { db } from '@/lib/db';
import { sendEmailVerificationCode } from '@/lib/email';
import { INITIAL_DEMO_NOTES } from '@/lib/demo-notes';
import { GUEST_COOKIE_NAME } from '@/lib/session-constants';

/** The user fields the client receives after signing in. */
export function toAuthUser(
  user: Pick<User, 'id' | 'email' | 'fontTheme' | 'colorTheme'> & {
    name?: string | null;
    emailVerifiedAt?: Date | null;
    emailVerified?: boolean;
  },
) {
  return {
    id: user.id,
    email: user.email,
    name: user.name ?? null,
    fontTheme: user.fontTheme,
    colorTheme: user.colorTheme,
    emailVerified: user.emailVerified ?? Boolean(user.emailVerifiedAt),
  };
}

export const EMAIL_VERIFICATION_TTL_MS = 30 * 60 * 1000;
const hashCode = (code: string) => createHash('sha256').update(code).digest('hex');

/** Emails a new verification code, replacing any earlier one. */
export async function issueEmailVerificationCode(user: Pick<User, 'id' | 'email'>) {
  const code = randomInt(100000, 1000000).toString();
  const data = { codeHash: hashCode(code), expiresAt: new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS), createdAt: new Date() };
  await db.emailVerificationCode.upsert({ where: { userId: user.id }, create: { userId: user.id, ...data }, update: data });
  return sendEmailVerificationCode(user.email, code);
}

/** Marks the email verified when `code` is the user's current code. Each code works once. */
export async function confirmEmailVerificationCode(userId: string, code: string): Promise<boolean> {
  const stored = await db.emailVerificationCode.findUnique({ where: { userId } });
  if (!stored || stored.expiresAt <= new Date()) return false;
  if (!timingSafeEqual(Buffer.from(stored.codeHash), Buffer.from(hashCode(code.trim())))) return false;
  await db.$transaction([
    db.emailVerificationCode.delete({ where: { userId } }),
    db.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } }),
  ]);
  return true;
}

/** Moves the notes written in this browser's guest session into the account. Returns how many moved. */
export async function claimGuestNotes(userId: string): Promise<number> {
  const guestId = (await cookies()).get(GUEST_COOKIE_NAME)?.value;
  if (!guestId) return 0;
  const { count } = await db.note.updateMany({
    where: { guestId, userId: null },
    data: { userId, guestId: null },
  });
  return count;
}

export async function seedDemoNotes(userId: string): Promise<void> {
  await db.note.createMany({
    data: INITIAL_DEMO_NOTES.map((demoNote) => ({
      userId,
      title: demoNote.title,
      content: demoNote.content,
      tags: JSON.stringify(demoNote.tags),
      isArchived: demoNote.isArchived,
    })),
  });
}
