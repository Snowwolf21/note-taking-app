import { backupDir, run } from './db-config.mts';
import { restoreDrill } from '../src/server/maintenance/restore-drill.ts';

await run(async () => {
  const result = await restoreDrill(backupDir);
  if (!result.ok) throw new Error(`Restore test of ${result.backupFile} failed: ${result.problems.join(' ')}`);
  console.log(`✓ Restore test passed: ${result.backupFile} restores intact and the app can read it.`);
});
