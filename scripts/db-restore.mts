import { backupDir, databaseFile, run } from './db-config.mts';
import { listBackups, restoreBackup } from '../src/server/maintenance/backup.ts';

// Usage: npm run db:restore -- <backup file | latest> --yes   (stop the app first)
await run(async () => {
  const [choice] = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
  const backupFile = choice === 'latest' ? listBackups(backupDir)[0] : choice;
  if (!backupFile) throw new Error('Name a backup file, or "latest".');
  if (!process.argv.includes('--yes')) {
    throw new Error(`This replaces ${databaseFile()} with ${backupFile}. Stop the app, then run again with --yes.`);
  }
  const { previous } = await restoreBackup({ backupFile, targetFile: databaseFile() });
  console.log(`✓ Restored ${backupFile}.`);
  if (previous) console.log(`  The database it replaced is kept at ${previous}.`);
});
