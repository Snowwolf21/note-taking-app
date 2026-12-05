import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { listMigrations } from './migrate';

/**
 * Rolling back a deploy brings back the previous code, but not the previous database: the schema stays as the
 * newer deploy left it. That only works if every migration keeps what the previous code relies on, so each one
 * may add tables, columns and indexes, but may not remove or retype a column, or add a required column the
 * previous code would not fill in. To remove something, stop using it in one deploy and drop it in a later one,
 * and list that migration here with the reason.
 */
const REVIEWED_EXCEPTIONS: Record<string, string> = {
  // Shipped before this rule existed. Code from before it creates sessions without a familyId, which this
  // schema refuses, so no deploy older than this migration may run on a database that has it: never roll
  // production back past the first deploy that includes it.
  '20261015055001_add_refresh_token_rotation': 'adds required column AuthSession.familyId with no default',
};

type Column = { type: string; notnull: number; dflt_value: unknown; pk: number };
type Schema = Map<string, Map<string, Column>>;

const MIGRATIONS = path.resolve(import.meta.dirname, '../../../prisma/migrations');
let dir: string;
let client: Client;

async function schemaOf(db: Client): Promise<Schema> {
  const tables = (await db.execute(`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name != '_prisma_migrations'`)).rows;
  const schema: Schema = new Map();
  for (const { name } of tables) {
    const columns = (await db.execute(`PRAGMA table_info("${name}")`)).rows as unknown as (Column & { name: string })[];
    schema.set(String(name), new Map(columns.map((column) => [column.name, column])));
  }
  return schema;
}

function breakingChanges(before: Schema, after: Schema): string[] {
  const changes: string[] = [];
  for (const [table, columns] of before) {
    const now = after.get(table);
    if (!now) { changes.push(`drops table ${table}`); continue; }
    for (const [name, column] of columns) {
      const next = now.get(name);
      if (!next) changes.push(`drops column ${table}.${name}`);
      else if (next.type !== column.type) changes.push(`changes ${table}.${name} from ${column.type} to ${next.type}`);
      else if (next.notnull && !column.notnull && next.dflt_value === null) changes.push(`makes ${table}.${name} required`);
    }
    for (const [name, column] of now) {
      if (!columns.has(name) && column.notnull && column.dflt_value === null && !column.pk) {
        changes.push(`adds required column ${table}.${name} with no default`);
      }
    }
  }
  return changes;
}

const steps: { name: string; changes: string[] }[] = [];

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'inkwell-expand-'));
  client = createClient({ url: `file:${path.join(dir, 'db.db')}` });
  let before = await schemaOf(client);
  for (const migration of listMigrations(MIGRATIONS)) {
    await client.executeMultiple(migration.sql);
    const after = await schemaOf(client);
    steps.push({ name: migration.name, changes: breakingChanges(before, after) });
    before = after;
  }
});
afterAll(() => {
  client.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('every migration keeps the previous deploy working, so a rollback is safe', () => {
  it.each(listMigrations(MIGRATIONS).map((m) => m.name))('%s', (name) => {
    const { changes } = steps.find((step) => step.name === name)!;
    // A reviewed exception must still do only what was reviewed.
    expect(changes).toEqual(REVIEWED_EXCEPTIONS[name] ? [REVIEWED_EXCEPTIONS[name]] : []);
  });

  it('notices a breaking change', () => {
    const column = (notnull: number, dflt_value: unknown = null): Column => ({ type: 'TEXT', notnull, dflt_value, pk: 0 });
    const before: Schema = new Map([['Note', new Map([['id', { ...column(1), pk: 1 }], ['title', column(1)], ['tags', column(0)]])]]);
    const after: Schema = new Map([['Note', new Map([['id', { ...column(1), pk: 1 }], ['tags', column(1)], ['ownerId', column(1)], ['color', column(1, "'red'")]])]]);
    expect(breakingChanges(before, after)).toEqual([
      'drops column Note.title',
      'makes Note.tags required',
      'adds required column Note.ownerId with no default',
    ]);
    expect(breakingChanges(before, new Map())).toEqual(['drops table Note']);
  });
});
