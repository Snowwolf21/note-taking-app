import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { vi } from 'vitest';

/**
 * Creates a temporary SQLite database from the checked-in migrations and points DATABASE_URL at it.
 * Call it before importing '@/lib/db'. Returns the cleanup function.
 */
export async function createTestDatabase(): Promise<() => void> {
  const dir = mkdtempSync(path.join(tmpdir(), 'inkwell-test-'));
  const url = `file:${path.join(dir, 'test.db')}`;
  vi.stubEnv('DATABASE_URL', url);
  const client = createClient({ url });
  const migrations = path.resolve(import.meta.dirname, '../../prisma/migrations');
  for (const name of readdirSync(migrations).filter((entry) => /^\d/.test(entry)).sort()) {
    await client.executeMultiple(readFileSync(path.join(migrations, name, 'migration.sql'), 'utf8'));
  }
  client.close();
  return () => {
    rmSync(dir, { recursive: true, force: true });
    vi.unstubAllEnvs();
  };
}
