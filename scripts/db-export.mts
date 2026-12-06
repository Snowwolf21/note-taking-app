import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient } from '@libsql/client';
import { backupDir, backupKeep, databaseUrl, run } from './db-config.mts';
import { exportDatabase } from '../src/server/maintenance/export.ts';
import { createBackup, pruneBackups, verifyBackup } from '../src/server/maintenance/backup.ts';

/**
 * npm run db:export — copies DATABASE_URL (a hosted Turso database, or a local file) into BACKUP_DIR as a
 * backup with a manifest, exactly like db:backup does for a local file. Follow it with db:restore-drill.
 * A read-only token in DATABASE_AUTH_TOKEN is enough.
 */
await run(async () => {
  const source = createClient({ url: databaseUrl, authToken: process.env.DATABASE_AUTH_TOKEN, intMode: 'bigint' });
  const scratch = mkdtempSync(path.join(tmpdir(), 'inkwell-export-'));
  try {
    const exported = path.join(scratch, 'export.db');
    const { rowCounts } = await exportDatabase({ source, targetFile: exported });
    const manifest = await createBackup({ databaseFile: exported, backupDir });
    const checked = await verifyBackup(path.join(backupDir, manifest.file));
    if (!checked.ok) throw new Error(`The exported backup failed its check: ${checked.problems.join(' ')}`);
    const removed = pruneBackups(backupDir, backupKeep);
    const rows = Object.entries(rowCounts).filter(([table]) => !table.startsWith('_')).map(([table, count]) => `${table} ${count}`).join(', ');
    console.log(`✓ Exported to ${path.join(backupDir, manifest.file)} (${Math.ceil(manifest.bytes / 1024)} KB; ${rows})`);
    if (removed.length) console.log(`  Removed ${removed.length} old backup(s), keeping the newest ${backupKeep}.`);
  } finally {
    source.close();
    rmSync(scratch, { recursive: true, force: true });
  }
});
