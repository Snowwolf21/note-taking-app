import { existsSync } from 'node:fs';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { databaseFilePath } from '../src/server/maintenance/backup.ts';
import { applyMigrations } from '../src/server/maintenance/migrate.ts';

// The same settings the app and the Prisma CLI use. A Vercel build uses only Vercel's settings, so a local
// file can never hide one that is missing there.
const envFile = path.join(process.cwd(), '.env.local');
if (!process.env.VERCEL_ENV && existsSync(envFile)) process.loadEnvFile(envFile);

export const databaseUrl = process.env.DATABASE_URL || `file:${path.join(process.cwd(), 'prisma', 'dev.db')}`;
export const databaseFile = () => databaseFilePath(databaseUrl);
/** Keep backups on another disk or synced storage: a copy on the same disk does not survive losing it. */
export const backupDir = path.resolve(process.env.BACKUP_DIR || 'backups');
export const backupKeep = Number(process.env.BACKUP_KEEP || 14);

/** Runs a command and turns any error into one readable line and a failing exit code. */
export async function run(task: () => Promise<void>) {
  try {
    await task();
  } catch (error) {
    console.error(`✗ ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}

/** Applies pending migrations to DATABASE_URL, local or hosted. */
export async function migrateDatabase() {
  const client = createClient({ url: databaseUrl, authToken: process.env.DATABASE_AUTH_TOKEN });
  try {
    const applied = await applyMigrations(client, path.join(process.cwd(), 'prisma', 'migrations'));
    console.log(applied.length ? `✓ Applied ${applied.length} migration(s): ${applied.join(', ')}` : '✓ The database is up to date.');
  } finally {
    client.close();
  }
}
