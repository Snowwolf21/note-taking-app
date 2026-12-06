import type { PrismaClient } from '@prisma/client';
import {
  GUEST_COOKIE_MAX_AGE_SECONDS,
  SESSION_ABSOLUTE_TIMEOUT_MS,
  SESSION_IDLE_TIMEOUT_MS,
} from '../../lib/session-constants.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
/** Extra time before guest notes are removed, so a clock difference never cuts a live guest short. */
export const GUEST_NOTE_GRACE_MS = DAY_MS;
/** Usage history is kept for 13 months, enough to compare a month with the same month last year. */
export const USAGE_EVENT_RETENTION_MS = 400 * DAY_MS;

export interface CleanupCounts {
  usedRefreshTokens: number;
  passwordResetTokens: number;
  emailVerificationCodes: number;
  authSessions: number;
  /** Paid-call records older than USAGE_EVENT_RETENTION_MS. */
  usageEvents: number;
  guestNotes: number;
  /** Guests whose notes were removed. */
  guests: number;
}

/**
 * Removes rows nobody can use any more:
 * - refresh tokens past their expiry, kept until then only to detect reuse;
 * - password reset codes past their 10 minutes, and email verification codes past their 30;
 * - sessions past the 15-minute idle or 7-day absolute limit, which the app would refuse anyway;
 * - usage records (paid calls) older than 400 days;
 * - notes of guests whose cookie has expired. The cookie is set once and lasts 30 days, and a guest's first note
 *   is written after it is set, so a guest whose first note is older than that can no longer reach any of them.
 *
 * With `dryRun`, counts what would be removed and changes nothing.
 */
export async function purgeExpiredData(
  db: PrismaClient,
  { now = new Date(), dryRun = false }: { now?: Date; dryRun?: boolean } = {},
): Promise<CleanupCounts> {
  const expiredTokens = { expiresAt: { lt: now } };
  const deadSessions = {
    OR: [
      { createdAt: { lte: new Date(now.getTime() - SESSION_ABSOLUTE_TIMEOUT_MS) } },
      { lastActivityAt: { lte: new Date(now.getTime() - SESSION_IDLE_TIMEOUT_MS) } },
    ],
  };
  const guestCutoff = new Date(now.getTime() - GUEST_COOKIE_MAX_AGE_SECONDS * 1000 - GUEST_NOTE_GRACE_MS);
  const lostGuests = (await db.note.groupBy({
    by: ['guestId'],
    where: { guestId: { not: null }, userId: null },
    having: { createdAt: { _min: { lt: guestCutoff } } },
  })).map((group) => group.guestId as string);
  const lostGuestNotes = { guestId: { in: lostGuests }, userId: null };
  const oldUsage = { createdAt: { lt: new Date(now.getTime() - USAGE_EVENT_RETENTION_MS) } };

  if (dryRun) {
    const [usedRefreshTokens, passwordResetTokens, emailVerificationCodes, authSessions, usageEvents, guestNotes] = await Promise.all([
      db.usedRefreshToken.count({ where: expiredTokens }),
      db.passwordResetToken.count({ where: expiredTokens }),
      db.emailVerificationCode.count({ where: expiredTokens }),
      db.authSession.count({ where: deadSessions }),
      db.usageEvent.count({ where: oldUsage }),
      lostGuests.length ? db.note.count({ where: lostGuestNotes }) : 0,
    ]);
    return { usedRefreshTokens, passwordResetTokens, emailVerificationCodes, authSessions, usageEvents, guestNotes, guests: lostGuests.length };
  }

  const usedRefreshTokens = (await db.usedRefreshToken.deleteMany({ where: expiredTokens })).count;
  const passwordResetTokens = (await db.passwordResetToken.deleteMany({ where: expiredTokens })).count;
  const emailVerificationCodes = (await db.emailVerificationCode.deleteMany({ where: expiredTokens })).count;
  const authSessions = (await db.authSession.deleteMany({ where: deadSessions })).count;
  const usageEvents = (await db.usageEvent.deleteMany({ where: oldUsage })).count;
  let guestNotes = 0;
  // In batches, to stay under SQLite's limit on query parameters.
  for (let start = 0; start < lostGuests.length; start += 500) {
    const batch = lostGuests.slice(start, start + 500);
    guestNotes += (await db.note.deleteMany({ where: { guestId: { in: batch }, userId: null } })).count;
  }
  return { usedRefreshTokens, passwordResetTokens, emailVerificationCodes, authSessions, usageEvents, guestNotes, guests: lostGuests.length };
}
