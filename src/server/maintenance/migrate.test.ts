import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { applyMigrations, listMigrations, MigrationError } from './migrate';

const MIGRATIONS = path.resolve(import.meta.dirname, '../../../prisma/migrations');
let dir: string;
let url: string;
let client: Client;

beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'inkwell-migrate-'));
  url = `file:${path.join(dir, 'app.db')}`;
  client = createClient({ url });
});
afterEach(() => {
  client.close();
  rmSync(dir, { recursive: true, force: true });
});

const tables = async () => (await client.execute(`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`)).rows.map((row) => row.name);

describe('applying migrations', () => {
  it('builds an empty database to the current schema, then has nothing left to do', async () => {
    const names = listMigrations(MIGRATIONS).map((m) => m.name);
    expect(await applyMigrations(client, MIGRATIONS)).toEqual(names);
    expect(await tables()).toEqual(expect.arrayContaining(['Note', 'User', 'EmailVerificationCode', '_prisma_migrations']));
    expect(await applyMigrations(client, MIGRATIONS)).toEqual([]);
  });

  it('applies only the ones a database is missing', async () => {
    const all = listMigrations(MIGRATIONS);
    const partial = path.join(dir, 'partial');
    for (const m of all.slice(0, 5)) cpSync(path.join(MIGRATIONS, m.name), path.join(partial, m.name), { recursive: true });
    await applyMigrations(client, partial);
    expect(await applyMigrations(client, MIGRATIONS)).toEqual(all.slice(5).map((m) => m.name));
  });

  it('keeps records Prisma itself accepts', { timeout: 60_000 }, async () => {
    await applyMigrations(client, MIGRATIONS);
    client.close();
    const status = execFileSync('npx', ['prisma', 'migrate', 'status'], {
      env: { ...process.env, DATABASE_URL: url }, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    });
    expect(status).toContain('Database schema is up to date');
    client = createClient({ url });
  });

  it('stops at a failing migration and refuses to continue until it is resolved', async () => {
    const broken = path.join(dir, 'broken');
    cpSync(MIGRATIONS, broken, { recursive: true });
    const bad = path.join(broken, '29991231000000_broken');
    cpSync(path.join(broken, listMigrations(broken)[0].name), bad, { recursive: true });
    writeFileSync(path.join(bad, 'migration.sql'), 'CREATE TABLE "Note" ("id" TEXT);');

    await expect(applyMigrations(client, broken)).rejects.toThrow(/29991231000000_broken failed/);
    await expect(applyMigrations(client, broken)).rejects.toBeInstanceOf(MigrationError);
  });
});
