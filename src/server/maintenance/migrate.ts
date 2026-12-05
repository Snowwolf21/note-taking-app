import { createHash, randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Client } from '@libsql/client';

/**
 * Applies the checked-in Prisma migrations to any libSQL database, local or hosted. Prisma's own
 * `migrate deploy` cannot reach a hosted libSQL database, so this does the same job and keeps the same
 * `_prisma_migrations` records, so either tool can be used on the same database afterwards.
 */
export class MigrationError extends Error {}

const CREATE_TABLE = `CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
    "id"                    TEXT PRIMARY KEY NOT NULL,
    "checksum"              TEXT NOT NULL,
    "finished_at"           DATETIME,
    "migration_name"        TEXT NOT NULL,
    "logs"                  TEXT,
    "rolled_back_at"        DATETIME,
    "started_at"            DATETIME NOT NULL DEFAULT current_timestamp,
    "applied_steps_count"   INTEGER UNSIGNED NOT NULL DEFAULT 0
)`;

export function listMigrations(dir: string) {
  return readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^\d/.test(entry.name))
    .map((entry) => entry.name)
    .sort()
    .map((name) => {
      const sql = readFileSync(path.join(dir, name, 'migration.sql'), 'utf8');
      return { name, sql, checksum: createHash('sha256').update(sql).digest('hex') };
    });
}

/** Applies every migration not yet applied, oldest first. Returns their names. */
export async function applyMigrations(client: Client, dir: string): Promise<string[]> {
  await client.execute(CREATE_TABLE);
  const rows = (await client.execute('SELECT migration_name, finished_at, rolled_back_at FROM "_prisma_migrations"')).rows;
  const failed = rows.find((row) => row.finished_at === null && row.rolled_back_at === null);
  if (failed) {
    throw new MigrationError(`Migration ${failed.migration_name} failed earlier and was never resolved. Fix the database, then mark it with  npx prisma migrate resolve.`);
  }
  const applied = new Set(rows.filter((row) => row.finished_at !== null).map((row) => String(row.migration_name)));

  const done: string[] = [];
  for (const migration of listMigrations(dir).filter((m) => !applied.has(m.name))) {
    const id = randomUUID();
    await client.execute({
      sql: 'INSERT INTO "_prisma_migrations" (id, checksum, migration_name, started_at, applied_steps_count) VALUES (?, ?, ?, ?, 0)',
      args: [id, migration.checksum, migration.name, Date.now()],
    });
    try {
      await client.executeMultiple(migration.sql);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await client.execute({ sql: 'UPDATE "_prisma_migrations" SET logs = ? WHERE id = ?', args: [message, id] });
      throw new MigrationError(`Migration ${migration.name} failed: ${message}`);
    }
    await client.execute({
      sql: 'UPDATE "_prisma_migrations" SET finished_at = ?, applied_steps_count = 1 WHERE id = ?',
      args: [Date.now(), id],
    });
    done.push(migration.name);
  }
  return done;
}
