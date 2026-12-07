import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDatabase } from '@/test/database';
import { createBackup, databaseFilePath } from './backup';
import { restoreDrill } from './restore-drill';
import { exportDatabase } from './export';

let removeDatabase: () => void;
let db: typeof import('@/lib/db')['db'];
let source: Client;
let scratch: string;

beforeAll(async () => {
  // The app's real schema, migrated as in production; the export reads it through a plain libSQL client, as it
  // reads Turso.
  removeDatabase = await createTestDatabase();
  ({ db } = await import('@/lib/db'));
  source = createClient({ url: `file:${databaseFilePath(process.env.DATABASE_URL!)}`, intMode: 'bigint' });
  // Turso runs in WAL mode, where a long read never blocks the app's writes; the test database does the same.
  await source.execute('PRAGMA journal_mode = WAL');
});
afterAll(async () => {
  source.close();
  await db.$disconnect();
  removeDatabase();
});
beforeEach(async () => {
  scratch = mkdtempSync(path.join(tmpdir(), 'inkwell-export-test-'));
  await db.note.deleteMany();
  await db.user.deleteMany();
  await db.user.create({ data: { id: 'u1', email: 'a@example.com', passwordHash: 'x', name: 'Zoë "quotes" O\'Brien' } });
  // More than one batch of 500, so paging is exercised.
  await db.note.createMany({
    data: Array.from({ length: 1234 }, (_, n) => ({ title: `Note ${n}`, content: n === 7 ? '# 日本語 — emoji 🎉\n\nnull\0byte' : 'text', userId: 'u1' })),
  });
  return () => rmSync(scratch, { recursive: true, force: true });
});

const read = async (file: string, sql: string) => {
  const client = createClient({ url: `file:${file}`, intMode: 'bigint' });
  try {
    return (await client.execute(sql)).rows;
  } finally {
    client.close();
  }
};

describe('exporting a hosted database', () => {
  it('copies every table, row, value and index exactly', async () => {
    const target = path.join(scratch, 'copy.db');
    const { rowCounts } = await exportDatabase({ source, targetFile: target });
    expect(rowCounts).toMatchObject({ User: 1, Note: 1234 });

    const query = 'SELECT id, title, content, userId, createdAt FROM Note ORDER BY id';
    expect(await read(target, query)).toEqual((await source.execute(query)).rows);
    expect((await read(target, 'SELECT name FROM User'))[0].name).toBe('Zoë "quotes" O\'Brien');
    const schema = "SELECT type, name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name";
    expect(await read(target, schema)).toEqual((await source.execute(schema)).rows);
  });

  it('is one consistent moment even while the app keeps writing', async () => {
    const target = path.join(scratch, 'copy.db');
    const writing = (async () => {
      for (let n = 0; n < 20; n++) await db.note.create({ data: { title: `Late ${n}`, content: '', userId: 'u1' } });
    })();
    const { rowCounts } = await exportDatabase({ source, targetFile: target });
    await writing;
    const copied = Number((await read(target, 'SELECT COUNT(*) AS c FROM Note'))[0].c);
    expect(copied).toBe(rowCounts.Note);
    expect(copied).toBeGreaterThanOrEqual(1234);
  });

  it('becomes a backup that passes the same restore test as a local one', async () => {
    const target = path.join(scratch, 'copy.db');
    await exportDatabase({ source, targetFile: target });
    const backups = path.join(scratch, 'backups');
    const manifest = await createBackup({ databaseFile: target, backupDir: backups });
    expect(manifest.rowCounts.Note).toBe(1234);
    const drill = await restoreDrill(backups);
    expect(drill.problems).toEqual([]);
    expect(drill.ok).toBe(true);
  });

  it('never overwrites a file, and a failed export leaves nothing that looks like a backup', async () => {
    const existing = path.join(scratch, 'copy.db');
    await exportDatabase({ source, targetFile: existing });
    await expect(exportDatabase({ source, targetFile: existing })).rejects.toThrow(/overwrite/);

    // The connection drops halfway through copying the notes.
    let noteReads = 0;
    const failing = {
      transaction: async (mode: 'read') => {
        const real = await source.transaction(mode);
        return new Proxy(real, {
          get: (target, key) => key === 'execute'
            ? (statement: Parameters<typeof real.execute>[0]) => {
              const sql = typeof statement === 'string' ? statement : statement.sql;
              if (sql.includes('FROM "Note" WHERE rowid') && ++noteReads === 2) throw new Error('connection reset');
              return target.execute(statement);
            }
            : (() => {
              const value = Reflect.get(target, key);
              return typeof value === 'function' ? value.bind(target) : value;
            })(),
        });
      },
    } as unknown as Client;
    await expect(exportDatabase({ source: failing, targetFile: path.join(scratch, 'failed.db') })).rejects.toThrow('connection reset');
    expect(readdirSync(scratch).filter((name) => name.startsWith('failed'))).toEqual([]);
    expect(existsSync(path.join(scratch, 'failed.db.partial'))).toBe(false);
  });
});
