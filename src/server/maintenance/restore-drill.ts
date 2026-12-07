import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { PrismaLibSql } from '@prisma/adapter-libsql';
import { BackupError, listBackups, restoreBackup, verifyBackup, type VerifyResult } from './backup.ts';

export interface DrillResult extends VerifyResult {
  backupFile: string;
}

/**
 * A restore test: restores the newest backup into a scratch folder, checks it against its manifest, and reads it
 * with the app's own database client. Nothing outside the scratch folder is touched.
 */
export async function restoreDrill(backupDir: string): Promise<DrillResult> {
  const [backupFile] = listBackups(backupDir);
  if (!backupFile) throw new BackupError(`No backups found in ${backupDir}`);
  const checked = await verifyBackup(backupFile);
  if (!checked.ok) return { ...checked, backupFile };

  const scratch = mkdtempSync(path.join(tmpdir(), 'inkwell-restore-drill-'));
  try {
    const target = path.join(scratch, 'restored.db');
    await restoreBackup({ backupFile, targetFile: target });
    const result = await verifyBackup(backupFile, target);

    const prisma = new PrismaClient({ adapter: new PrismaLibSql({ url: `file:${target}` }) });
    try {
      const [users, notes] = await Promise.all([prisma.user.count(), prisma.note.count()]);
      if (users !== result.manifest.rowCounts.User || notes !== result.manifest.rowCounts.Note) {
        result.problems.push(`The app reads ${users} users and ${notes} notes, not the backed-up ${result.manifest.rowCounts.User} and ${result.manifest.rowCounts.Note}.`);
      }
    } catch (error) {
      result.problems.push(`The app could not read the restored database: ${error instanceof Error ? error.message.split('\n').pop() : error}`);
    } finally {
      await prisma.$disconnect();
    }
    return { ...result, ok: result.problems.length === 0, backupFile };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}
