import { existsSync, renameSync, rmSync } from 'node:fs';
import { createClient, type Client, type InArgs, type Transaction } from '@libsql/client';
import { BackupError } from './backup.ts';

/**
 * A copy of a hosted libSQL/Turso database as a local SQLite file, so production has a backup that does not
 * depend on the provider: the nightly workflow (.github/workflows/backup.yml) exports it, checks it with the
 * same backup manifest and restore test as a local database, encrypts it and stores it elsewhere.
 *
 * Everything is read inside one read transaction, so the copy is a single consistent moment even while the app
 * keeps writing, and only reads are needed: a read-only token is enough.
 */

const BATCH = 500;
const quote = (name: string) => `"${name.replace(/"/g, '""')}"`;

interface SchemaEntry {
  type: string;
  name: string;
  sql: string;
}

export interface ExportResult {
  /** Rows per table, read from the source and confirmed in the copy. */
  rowCounts: Record<string, number>;
}

export async function exportDatabase(options: { source: Client; targetFile: string }): Promise<ExportResult> {
  const { source, targetFile } = options;
  if (existsSync(targetFile)) throw new BackupError(`Refusing to overwrite ${targetFile}.`);
  // Built under a temporary name, so a failed export never leaves a file that looks complete.
  const partial = `${targetFile}.partial`;
  rmSync(partial, { force: true });

  const read = await source.transaction('read');
  let target: Client | undefined;
  try {
    target = createClient({ url: `file:${partial}`, intMode: 'bigint' });
    const schema = (await read.execute(
      // Internal tables and the indexes SQLite creates for constraints have no SQL of their own.
      "SELECT type, name, sql FROM sqlite_master WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%' ORDER BY rowid",
    )).rows.map((row) => ({ type: String(row.type), name: String(row.name), sql: String(row.sql) })) as SchemaEntry[];

    const tables = schema.filter((entry) => entry.type === 'table');
    // Tables first and filled before indexes and triggers exist: faster, and no trigger fires on copied rows.
    for (const table of tables) await target.execute(table.sql);
    const copy = target;

    const rowCounts: Record<string, number> = {};
    for (const table of tables) rowCounts[table.name] = await copyRows(read, copy, table.name);

    for (const entry of schema.filter((item) => item.type !== 'table')) await target.execute(entry.sql);

    for (const table of tables) {
      const copied = Number((await target.execute(`SELECT COUNT(*) AS count FROM ${quote(table.name)}`)).rows[0].count);
      if (copied !== rowCounts[table.name]) {
        throw new BackupError(`${table.name}: the copy has ${copied} rows, the source ${rowCounts[table.name]}.`);
      }
    }
    const integrity = String((await target.execute('PRAGMA integrity_check')).rows[0][0]);
    if (integrity !== 'ok') throw new BackupError(`The copy failed SQLite's integrity check: ${integrity}`);

    target.close();
    renameSync(partial, targetFile);
    return { rowCounts };
  } catch (error) {
    target?.close();
    rmSync(partial, { force: true });
    throw error;
  } finally {
    read.close();
  }
}

/** Copies a table in batches, in rowid order, so a large table never has to fit in memory at once. */
async function copyRows(read: Transaction, target: Client, table: string): Promise<number> {
  const columns = (await read.execute(`SELECT name FROM pragma_table_info(${`'${table.replace(/'/g, "''")}'`})`))
    .rows.map((row) => String(row.name));
  const insert = `INSERT INTO ${quote(table)} (${columns.map(quote).join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`;
  const select = `SELECT rowid AS "__export_rowid", ${columns.map(quote).join(', ')} FROM ${quote(table)} WHERE rowid > ? ORDER BY rowid LIMIT ${BATCH}`;

  let copied = 0;
  let after: unknown = BigInt(-1);
  for (;;) {
    const { rows } = await read.execute({ sql: select, args: [after] as InArgs });
    if (rows.length === 0) return copied;
    await target.batch(
      rows.map((row) => ({ sql: insert, args: columns.map((column) => row[column]) as InArgs })),
      'write',
    );
    copied += rows.length;
    after = rows[rows.length - 1].__export_rowid;
  }
}
