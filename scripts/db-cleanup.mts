import { databaseUrl, run } from './db-config.mts';
import { purgeExpiredData } from '../src/server/maintenance/cleanup.ts';

// Usage: npm run db:cleanup [-- --dry-run]
await run(async () => {
  const dryRun = process.argv.includes('--dry-run');
  process.env.DATABASE_URL = databaseUrl;
  const { db } = await import('../src/lib/db.ts');
  try {
    const counts = await purgeExpiredData(db, { dryRun });
    const verb = dryRun ? 'Would remove' : 'Removed';
    console.log(`✓ ${verb}: ${counts.usedRefreshTokens} used refresh tokens, ${counts.passwordResetTokens} reset codes, ${counts.emailVerificationCodes} verification codes, ` +
      `${counts.authSessions} ended sessions, ${counts.usageEvents} old usage records, ${counts.guestNotes} notes of ${counts.guests} expired guests.`);
  } finally {
    await db.$disconnect();
  }
});
