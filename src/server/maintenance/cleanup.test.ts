import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDatabase } from '@/test/database';
import { purgeExpiredData } from './cleanup';

let removeDatabase: () => void;
let db: typeof import('@/lib/db')['db'];

beforeAll(async () => {
  removeDatabase = await createTestDatabase();
  ({ db } = await import('@/lib/db'));
});
afterAll(async () => {
  await db.$disconnect();
  removeDatabase();
});

const now = new Date('2026-12-04T12:00:00Z');
const ago = (ms: number) => new Date(now.getTime() - ms);
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const ids = async (rows: Promise<{ id: string }[]>) => (await rows).map((row) => row.id).sort();

describe('cleaning up expired data', () => {
  beforeEach(async () => {
    for (const table of ['note', 'authSession', 'usedRefreshToken', 'passwordResetToken', 'emailVerificationCode', 'usageEvent', 'user'] as const) {
      await (db[table] as { deleteMany: () => Promise<unknown> }).deleteMany();
    }
    await db.user.create({ data: { id: 'u1', email: 'a@example.com', passwordHash: 'x' } });
    await db.usedRefreshToken.createMany({ data: [
      { id: 'rt-expired', tokenHash: 'h1', familyId: 'f', userId: 'u1', expiresAt: ago(MIN) },
      { id: 'rt-live', tokenHash: 'h2', familyId: 'f', userId: 'u1', expiresAt: ago(-DAY) },
    ] });
    await db.passwordResetToken.createMany({ data: [
      { id: 'code-expired', email: 'a@example.com', token: 't', expiresAt: ago(MIN), userId: 'u1' },
      { id: 'code-live', email: 'b@example.com', token: 't', expiresAt: ago(-5 * MIN) },
    ] });
    await db.user.create({ data: { id: 'u2', email: 'c@example.com', passwordHash: 'x' } });
    await db.emailVerificationCode.createMany({ data: [
      { userId: 'u1', codeHash: 'c', expiresAt: ago(MIN) },
      { userId: 'u2', codeHash: 'c', expiresAt: ago(-10 * MIN) },
    ] });
    await db.authSession.createMany({ data: [
      { id: 's-active', userId: 'u1', createdAt: ago(6 * DAY), lastActivityAt: ago(MIN) },
      { id: 's-idle', userId: 'u1', createdAt: ago(DAY), lastActivityAt: ago(16 * MIN) },
      { id: 's-too-old', userId: 'u1', createdAt: ago(7 * DAY + MIN), lastActivityAt: ago(MIN) },
    ] });
    await db.usageEvent.createMany({ data: [
      { id: 'usage-old', provider: 'resend', feature: 'verification', ok: true, createdAt: ago(401 * DAY) },
      { id: 'usage-recent', provider: 'resend', feature: 'verification', ok: true, createdAt: ago(399 * DAY) },
    ] });
    await db.note.createMany({ data: [
      // A guest whose cookie expired: every note goes, including one written later.
      { id: 'lost-1', title: '', content: 'a', guestId: 'guest_lost', createdAt: ago(32 * DAY) },
      { id: 'lost-2', title: '', content: 'b', guestId: 'guest_lost', createdAt: ago(2 * DAY) },
      // Within the cookie's 30 days plus a day of grace: kept.
      { id: 'guest-live', title: '', content: 'c', guestId: 'guest_live', createdAt: ago(30.5 * DAY) },
      // Account notes are never touched, however old.
      { id: 'mine', title: '', content: 'd', userId: 'u1', createdAt: ago(400 * DAY) },
    ] });
  });

  it('removes only what can no longer be used', async () => {
    const counts = await purgeExpiredData(db, { now });
    expect(counts).toEqual({ usedRefreshTokens: 1, passwordResetTokens: 1, emailVerificationCodes: 1, authSessions: 2, usageEvents: 1, guestNotes: 2, guests: 1 });

    expect(await ids(db.usedRefreshToken.findMany())).toEqual(['rt-live']);
    expect(await ids(db.passwordResetToken.findMany())).toEqual(['code-live']);
    expect((await db.emailVerificationCode.findMany()).map((row) => row.userId)).toEqual(['u2']);
    expect(await ids(db.authSession.findMany())).toEqual(['s-active']);
    expect(await ids(db.note.findMany())).toEqual(['guest-live', 'mine']);
    expect(await ids(db.usageEvent.findMany())).toEqual(['usage-recent']);
  });

  it('only counts in a dry run', async () => {
    const counts = await purgeExpiredData(db, { now, dryRun: true });
    expect(counts).toEqual({ usedRefreshTokens: 1, passwordResetTokens: 1, emailVerificationCodes: 1, authSessions: 2, usageEvents: 1, guestNotes: 2, guests: 1 });
    expect(await db.note.count()).toBe(4);
    expect(await db.authSession.count()).toBe(3);
  });

  it('can run again with nothing left to remove', async () => {
    await purgeExpiredData(db, { now });
    expect(await purgeExpiredData(db, { now })).toEqual({ usedRefreshTokens: 0, passwordResetTokens: 0, emailVerificationCodes: 0, authSessions: 0, usageEvents: 0, guestNotes: 0, guests: 0 });
  });
});

describe('indexes', () => {
  it.each([
    ['UsedRefreshToken', '"expiresAt" < ?', 'UsedRefreshToken_expiresAt_idx'],
    ['PasswordResetToken', '"expiresAt" < ?', 'PasswordResetToken_expiresAt_idx'],
    ['EmailVerificationCode', '"expiresAt" < ?', 'EmailVerificationCode_expiresAt_idx'],
    ['AuthSession', '"createdAt" <= ?', 'AuthSession_createdAt_idx'],
    ['UsageEvent', '"createdAt" < ?', 'UsageEvent_createdAt_idx'],
    ['SocialPost', '"noteId" = ?', 'SocialPost_noteId_idx'],
    ['SocialPost', '"accountId" = ?', 'SocialPost_accountId_idx'],
    ['LinkedInPost', '"noteId" = ?', 'LinkedInPost_noteId_idx'],
  ])('let %s be searched by %s without reading the whole table', async (table, condition, index) => {
    const plan = await db.$queryRawUnsafe<{ detail: string }[]>(`EXPLAIN QUERY PLAN SELECT rowid FROM "${table}" WHERE ${condition}`, 'x');
    expect(plan.map((step) => step.detail).join('\n')).toContain(index);
  });
});
