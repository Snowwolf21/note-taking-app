import { backupDir, backupKeep, databaseFile, run } from './db-config.mts';
import { createBackup, pruneBackups, verifyBackup } from '../src/server/maintenance/backup.ts';

await run(async () => {
  const manifest = await createBackup({ databaseFile: databaseFile(), backupDir });
  const checked = await verifyBackup(`${backupDir}/${manifest.file}`);
  if (!checked.ok) throw new Error(`The new backup failed its check: ${checked.problems.join(' ')}`);
  const removed = pruneBackups(backupDir, backupKeep);
  const rows = Object.entries(manifest.rowCounts).filter(([table]) => !table.startsWith('_')).map(([table, count]) => `${table} ${count}`).join(', ');
  console.log(`✓ Backed up to ${backupDir}/${manifest.file} (${Math.ceil(manifest.bytes / 1024)} KB; ${rows})`);
  if (removed.length) console.log(`  Removed ${removed.length} old backup(s), keeping the newest ${backupKeep}.`);
});
