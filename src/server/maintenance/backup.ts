import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';

/**
 * Backups of a SQLite database file. Each backup is a consistent copy taken with `VACUUM INTO`, which is safe
 * while the app is running, plus a manifest that records what the copy should contain, so a restore can be checked.
 *
 * A remote libSQL/Turso database is first copied to a local file by export.ts (`npm run db:export`), then backed up
 * and checked by these same functions.
 */

export interface BackupManifest {
  file: string;
  createdAt: string;
  sha256: string;
  bytes: number;
  /** Rows per table, to compare a restored copy with. */
  rowCounts: Record<string, number>;
  /** Prisma migrations applied to the database when it was copied. */
  migrations: string[];
}

export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupError';
  }
}

/** The database file behind a `file:` URL. Remote databases are refused. */
export function databaseFilePath(databaseUrl: string): string {
  if (!databaseUrl.startsWith('file:')) {
    throw new BackupError(
      'DATABASE_URL is not a local SQLite file. Back up a hosted libSQL/Turso database with `npm run db:export`.',
    );
  }
  return path.resolve(databaseUrl.slice('file:'.length));
}

const BACKUP_NAME = /^inkwell-(\d{8}T\d{6}Z)\.db$/;
const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
const sha256 = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
const sqlString = (value: string) => `'${value.replace(/'/g, "''")}'`;

async function withClient<T>(file: string, run: (client: Client) => Promise<T>): Promise<T> {
  const client = createClient({ url: `file:${file}` });
  try {
    return await run(client);
  } finally {
    client.close();
  }
}

async function describeDatabase(client: Client) {
  const tables = await client.execute(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
  );
  const rowCounts: Record<string, number> = {};
  for (const row of tables.rows) {
    const name = String(row.name);
    const result = await client.execute(`SELECT COUNT(*) AS count FROM "${name.replace(/"/g, '""')}"`);
    rowCounts[name] = Number(result.rows[0].count);
  }
  const migrations = '_prisma_migrations' in rowCounts
    ? (await client.execute(
      'SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL ORDER BY migration_name',
    )).rows.map((row) => String(row.migration_name))
    : [];
  return { rowCounts, migrations };
}

/** Copies the database into `backupDir` and writes its manifest. Returns the manifest. */
export async function createBackup(options: { databaseFile: string; backupDir: string; now?: Date }): Promise<BackupManifest> {
  const { databaseFile, backupDir, now = new Date() } = options;
  if (!existsSync(databaseFile)) throw new BackupError(`Database file not found: ${databaseFile}`);
  mkdirSync(backupDir, { recursive: true });

  const file = path.join(backupDir, `inkwell-${stamp(now)}.db`);
  if (existsSync(file)) throw new BackupError(`A backup with this timestamp already exists: ${file}`);
  // Write under a temporary name, so a crash never leaves a half-written file that looks like a backup.
  const partial = `${file}.partial`;
  rmSync(partial, { force: true });

  // VACUUM INTO copies one consistent snapshot; the manifest describes that copy, not the live file.
  await withClient(databaseFile, (client) => client.execute(`VACUUM INTO ${sqlString(partial)}`));
  const contents = await withClient(partial, describeDatabase);
  renameSync(partial, file);

  const manifest: BackupManifest = {
    file: path.basename(file),
    createdAt: now.toISOString(),
    sha256: sha256(file),
    bytes: statSync(file).size,
    ...contents,
  };
  writeFileSync(`${file}.json`, `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

/** Backups in `backupDir`, newest first. */
export function listBackups(backupDir: string): string[] {
  if (!existsSync(backupDir)) return [];
  return readdirSync(backupDir)
    .filter((name) => BACKUP_NAME.test(name))
    .sort()
    .reverse()
    .map((name) => path.join(backupDir, name));
}

/** Deletes all but the newest `keep` backups. Returns the deleted files. */
export function pruneBackups(backupDir: string, keep: number): string[] {
  if (!Number.isInteger(keep) || keep < 1) throw new BackupError('Keep at least one backup.');
  const removed = listBackups(backupDir).slice(keep);
  for (const file of removed) {
    rmSync(file, { force: true });
    rmSync(`${file}.json`, { force: true });
  }
  return removed;
}

export interface VerifyResult {
  ok: boolean;
  problems: string[];
  manifest: BackupManifest;
}

/**
 * Checks that a database file is a sound copy of the backup described by `manifest`: the file is intact,
 * SQLite finds no corruption, and every table holds the recorded number of rows.
 * Pass the restored copy to test a restore, or the backup itself.
 */
export async function verifyBackup(backupFile: string, restoredFile = backupFile): Promise<VerifyResult> {
  const manifestFile = `${backupFile}.json`;
  if (!existsSync(manifestFile)) throw new BackupError(`Manifest missing for ${backupFile}`);
  const manifest = JSON.parse(readFileSync(manifestFile, 'utf8')) as BackupManifest;
  const problems: string[] = [];

  if (sha256(backupFile) !== manifest.sha256) problems.push('The backup file has changed since it was written (checksum mismatch).');

  await withClient(restoredFile, async (client) => {
    const integrity = (await client.execute('PRAGMA integrity_check')).rows.map((row) => String(Object.values(row)[0]));
    if (integrity.join() !== 'ok') problems.push(`SQLite integrity check failed: ${integrity.slice(0, 3).join('; ')}`);
    const { rowCounts, migrations } = await describeDatabase(client);
    for (const [table, expected] of Object.entries(manifest.rowCounts)) {
      if (rowCounts[table] !== expected) problems.push(`${table}: expected ${expected} rows, found ${rowCounts[table] ?? 'no table'}.`);
    }
    if (migrations.join() !== manifest.migrations.join()) problems.push('The applied migrations differ from the manifest.');
  });

  return { ok: problems.length === 0, problems, manifest };
}

/** Restores `backupFile` into `targetFile`, keeping the file it replaces as `<target>.before-restore-<time>`. */
export async function restoreBackup(options: { backupFile: string; targetFile: string; now?: Date }): Promise<{ previous: string | null }> {
  const { backupFile, targetFile, now = new Date() } = options;
  const checked = await verifyBackup(backupFile);
  if (!checked.ok) throw new BackupError(`Refusing to restore a damaged backup: ${checked.problems.join(' ')}`);

  let previous: string | null = null;
  if (existsSync(targetFile)) {
    previous = `${targetFile}.before-restore-${stamp(now)}`;
    renameSync(targetFile, previous);
  }
  for (const suffix of ['-wal', '-shm', '-journal']) rmSync(`${targetFile}${suffix}`, { force: true });
  copyFileSync(backupFile, `${targetFile}.restoring`);
  renameSync(`${targetFile}.restoring`, targetFile);

  const restored = await verifyBackup(backupFile, targetFile);
  if (!restored.ok) throw new BackupError(`The restored database does not match the backup: ${restored.problems.join(' ')}`);
  return { previous };
}
