import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDatabase } from '@/test/database';

/** Every request gets the same code, as two people sometimes will. */
const code = vi.hoisted(() => ({ next: '123456' }));
vi.mock('node:crypto', async (importOriginal) => {
  const crypto = await importOriginal<typeof import('node:crypto')>();
  return { ...crypto, default: crypto, randomInt: () => Number(code.next) };
});
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined, set: () => undefined }) }));
vi.mock('@/lib/email', () => ({
  sendPasswordResetEmail: async () => ({ success: true }),
  sendEmailVerificationCode: async () => ({ success: true }),
  sendPasswordChangedEmail: async () => ({ success: true }),
}));

let removeDatabase: () => void;
let db: typeof import('@/lib/db')['db'];
let requestCode: typeof import('@/app/api/account/password-reset/route')['POST'];
let confirm: typeof import('@/app/api/account/password-reset/confirm/route')['POST'];

beforeAll(async () => {
  removeDatabase = await createTestDatabase();
  ({ db } = await import('@/lib/db'));
  ({ POST: requestCode } = await import('@/app/api/account/password-reset/route'));
  ({ POST: confirm } = await import('@/app/api/account/password-reset/confirm/route'));
});
afterAll(async () => {
  await db.$disconnect();
  removeDatabase();
});
beforeEach(async () => {
  (await import('@/lib/rate-limit')).clearMemoryRateLimits();
  code.next = '123456';
  await db.passwordResetToken.deleteMany();
  await db.user.deleteMany();
  await db.user.createMany({ data: [
    { id: 'a', email: 'a@example.com', passwordHash: 'x' },
    { id: 'b', email: 'b@example.com', passwordHash: 'x' },
  ] });
});

let ip = 0;
const post = (handler: (req: Request) => Promise<Response>, body: object) =>
  handler(new Request('http://localhost/api', { method: 'POST', body: JSON.stringify(body), headers: { 'x-forwarded-for': `10.2.0.${++ip % 250}` } }));

describe('password reset codes', () => {
  it('can be the same for two people at once', async () => {
    expect((await post(requestCode, { email: 'a@example.com' })).status).toBe(200);
    expect((await post(requestCode, { email: 'b@example.com' })).status).toBe(200);
    expect(await db.passwordResetToken.count()).toBe(2);

    expect((await post(confirm, { email: 'a@example.com', code: '123456', newPassword: 'new-pass-a' })).status).toBe(200);
    expect((await post(confirm, { email: 'b@example.com', code: '123456', newPassword: 'new-pass-b' })).status).toBe(200);
  });

  it('are replaced by a new request, so only the newest one works', async () => {
    await post(requestCode, { email: 'a@example.com' });
    code.next = '654321';
    await post(requestCode, { email: 'a@example.com' });
    expect(await db.passwordResetToken.count({ where: { email: 'a@example.com' } })).toBe(1);

    expect((await post(confirm, { email: 'a@example.com', code: '123456', newPassword: 'new-pass' })).status).toBe(400);
    expect((await post(confirm, { email: 'a@example.com', code: '654321', newPassword: 'new-pass' })).status).toBe(200);
  });

  it('only work for the email they were sent to, and only once', async () => {
    await post(requestCode, { email: 'a@example.com' });
    expect((await post(confirm, { email: 'b@example.com', code: '123456', newPassword: 'new-pass' })).status).toBe(400);
    expect((await post(confirm, { email: 'a@example.com', code: '123456', newPassword: 'new-pass' })).status).toBe(200);
    expect((await post(confirm, { email: 'a@example.com', code: '123456', newPassword: 'other-pass' })).status).toBe(400);
  });
});

describe('the migration to one code per email', () => {
  it('keeps the newest code for each email, including ones that share a code', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'inkwell-migration-'));
    const client = createClient({ url: `file:${path.join(dir, 'm.db')}` });
    try {
      const migrations = path.resolve(import.meta.dirname, '../../../prisma/migrations');
      const names = readdirSync(migrations).filter((name) => /^\d/.test(name)).sort();
      const target = names.indexOf('20261204160000_one_reset_code_per_email');
      const run = async (name: string) => client.executeMultiple(readFileSync(path.join(migrations, name, 'migration.sql'), 'utf8'));
      for (const name of names.slice(0, target)) await run(name);

      await client.executeMultiple(`
        INSERT INTO "PasswordResetToken" (id, email, token, expiresAt) VALUES ('old', 'a@example.com', 'h1', 0);
        INSERT INTO "PasswordResetToken" (id, email, token, expiresAt) VALUES ('new', 'a@example.com', 'h2', 0);
        INSERT INTO "PasswordResetToken" (id, email, token, expiresAt) VALUES ('other', 'b@example.com', 'h3', 0);
      `);
      await run(names[target]);

      const rows = await client.execute('SELECT id FROM "PasswordResetToken" ORDER BY id');
      expect(rows.rows.map((row) => row.id)).toEqual(['new', 'other']);
      await client.execute(`INSERT INTO "PasswordResetToken" (id, email, token, expiresAt) VALUES ('c', 'c@example.com', 'h2', 0)`);
    } finally {
      client.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
