import { databaseUrl, run } from './db-config.mts';
import { formatUsageReport, summarizeUsage, unitPrices } from '../src/server/usage/report.ts';

// Usage: npm run usage:report [-- --days 7]   Against production: DATABASE_URL=libsql://… DATABASE_AUTH_TOKEN=… npm run usage:report
await run(async () => {
  const daysArg = process.argv.indexOf('--days');
  const days = daysArg > 0 ? Number(process.argv[daysArg + 1]) : 30;
  if (!Number.isSafeInteger(days) || days < 1) throw new Error('--days must be a whole number of days, 1 or more.');
  process.env.DATABASE_URL = databaseUrl;
  const { db } = await import('../src/lib/db.ts');
  try {
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const [rows, accounts] = await Promise.all([
      db.usageEvent.findMany({ where: { createdAt: { gte: since } }, select: { provider: true, feature: true, userId: true, units: true, ok: true } }),
      db.user.count(),
    ]);
    console.log(formatUsageReport(summarizeUsage(rows, { days, accounts, prices: unitPrices(process.env) })));
  } finally {
    await db.$disconnect();
  }
});
