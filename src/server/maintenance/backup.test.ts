import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDatabase } from '@/test/database';
import {
  BackupError,
  createBackup,
  databaseFilePath,
  listBackups,
  pruneBackups,
  restoreBackup,
  verifyBackup,
} from './backup';
import { restoreDrill } from './restore-drill';

let removeDatabase: () => void;
let db: typeof import('@/lib/db')['db'];
let databaseFile: string;
let backupDir: string;

beforeAll(async () => {
  removeDatabase = await createTestDatabase();
  databaseFile = databaseFilePath(process.env.DATABASE_URL!);
  ({ db } = await import('@/lib/db'));
});
afterAll(async () => {
  await db.$disconnect();
  removeDatabase();
});
beforeEach(async () => {
  backupDir = mkdtempSync(path.join(tmpdir(), 'inkwell-backups-'));
  await db.note.deleteMany();
  await db.user.deleteMany();
  await db.user.create({ data: { id: 'u1', email: 'a@example.com', passwordHash: 'x' } });
  await db.note.createMany({ data: [1, 2, 3].map((n) => ({ title: `Note ${n}`, content: 'text', userId: 'u1' })) });
  return () => rmSync(backupDir, { recursive: true, force: true });
});

const at = (iso: string) => new Date(iso);

describe('backups', () => {
  it('copy the live database and record what the copy holds', async () => {
    const manifest = await createBackup({ databaseFile, backupDir, now: at('2026-12-04T03:00:00Z') });
    expect(manifest.file).toBe('inkwell-20261204T030000Z.db');
    expect(manifest.rowCounts).toMatchObject({ User: 1, Note: 3 });
    expect((await verifyBackup(path.join(backupDir, manifest.file))).ok).toBe(true);
  });

  it('pass a restore test that reads them with the app\'s own client', async () => {
    await createBackup({ databaseFile, backupDir });
    const drill = await restoreDrill(backupDir);
    expect(drill.problems).toEqual([]);
    expect(drill.ok).toBe(true);
  });

  it('restore the data as it was, keeping the database they replace', async () => {
    await createBackup({ databaseFile, backupDir, now: at('2026-12-04T03:00:00Z') });
    const target = path.join(backupDir, 'target.db');
    writeFileSync(target, 'the database being replaced');

    const { previous } = await restoreBackup({ backupFile: listBackups(backupDir)[0], targetFile: target, now: at('2026-12-05T09:00:00Z') });
    expect(previous).toBe(`${target}.before-restore-20261205T090000Z`);
    expect(readFileSync(previous!, 'utf8')).toBe('the database being replaced');
    expect((await verifyBackup(listBackups(backupDir)[0], target)).ok).toBe(true);
  });

  it('refuse to restore a damaged backup and leave the database alone', async () => {
    await createBackup({ databaseFile, backupDir });
    const [backupFile] = listBackups(backupDir);
    const bytes = readFileSync(backupFile);
    bytes[bytes.length - 100] ^= 0xff;
    writeFileSync(backupFile, bytes);

    expect((await verifyBackup(backupFile)).problems).toContainEqual(expect.stringMatching(/checksum/));
    const target = path.join(backupDir, 'target.db');
    writeFileSync(target, 'current');
    await expect(restoreBackup({ backupFile, targetFile: target })).rejects.toThrow(/damaged backup/);
    expect(readFileSync(target, 'utf8')).toBe('current');
  });

  it('fail the restore test when the copy does not hold what was backed up', async () => {
    const manifest = await createBackup({ databaseFile, backupDir });
    const manifestFile = path.join(backupDir, `${manifest.file}.json`);
    writeFileSync(manifestFile, JSON.stringify({ ...manifest, rowCounts: { ...manifest.rowCounts, Note: 4 } }));
    const drill = await restoreDrill(backupDir);
    expect(drill.ok).toBe(false);
    expect(drill.problems.join(' ')).toMatch(/Note: expected 4 rows, found 3/);
  });

  it('keep only the newest ones', async () => {
    for (const day of ['01', '02', '03', '04']) await createBackup({ databaseFile, backupDir, now: at(`2026-12-${day}T03:00:00Z`) });
    const removed = pruneBackups(backupDir, 2);
    expect(removed.map((file) => path.basename(file))).toEqual(['inkwell-20261202T030000Z.db', 'inkwell-20261201T030000Z.db']);
    expect(listBackups(backupDir).map((file) => path.basename(file))).toEqual(['inkwell-20261204T030000Z.db', 'inkwell-20261203T030000Z.db']);
    expect(existsSync(path.join(backupDir, 'inkwell-20261201T030000Z.db.json'))).toBe(false);
  });

  it('are only taken of local SQLite files; a remote database is pointed to db:export', () => {
    expect(() => databaseFilePath('libsql://notes.turso.io')).toThrow(/npm run db:export/);
    expect(() => databaseFilePath('libsql://notes.turso.io')).toThrow(BackupError);
    expect(databaseFilePath('file:prisma/dev.db')).toBe(path.resolve('prisma/dev.db'));
  });
});
