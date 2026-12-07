import { cookies } from 'next/headers';
import { db } from '@/lib/db';
import { INITIAL_DEMO_NOTES } from '@/lib/demo-notes';
import type { getNoteOwner, getNoteOwnerWhere } from '@/lib/note-ownership';
import { trashCutoff } from '@/lib/trash';
import type { logger } from '@/lib/logger';
import { maySeedGuest } from './limits';

/** Work a list load does on the side: sample notes for a new guest, and emptying expired trash. */

type Owner = Awaited<ReturnType<typeof getNoteOwner>>;
type OwnerWhere = ReturnType<typeof getNoteOwnerWhere>;

const GUEST_SEEDED_COOKIE = 'inkwell_guest_seeded';

/** A first-time guest gets the sample notes once; a guest who deleted them never gets them back. */
export async function seedNewGuest(req: Request, owner: Owner, ownerWhere: OwnerWhere) {
  const cookieStore = await cookies();
  if (cookieStore.has(GUEST_SEEDED_COOKIE)) return;
  const existingCount = await db.note.count({ where: ownerWhere });
  // A script that drops its cookies is a new guest each time: past a limit per address, no sample notes.
  if (existingCount === 0 && await maySeedGuest(req)) {
    await db.note.createMany({
      data: INITIAL_DEMO_NOTES.map((demoNote) => ({
        ...owner,
        title: demoNote.title,
        content: demoNote.content,
        tags: JSON.stringify(demoNote.tags),
        isArchived: demoNote.isArchived,
      })),
    });
  }
  cookieStore.set(GUEST_SEEDED_COOKIE, '1', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
  });
}

/**
 * There is no scheduler, so a visit clears out the owner's expired trash. The same read gives the trash
 * count, and the delete only runs when something has expired, so a list load is normally read-only.
 * Returns how many notes are left in the trash.
 */
export async function purgeExpiredTrash(ownerWhere: OwnerWhere, log: ReturnType<typeof logger.child>): Promise<number> {
  const trashStats = await db.note.aggregate({
    where: { ...ownerWhere, deletedAt: { not: null } },
    _count: { _all: true },
    _min: { deletedAt: true },
  });
  let trashCount = trashStats._count._all;
  const cutoff = trashCutoff();
  if (trashStats._min.deletedAt && trashStats._min.deletedAt < cutoff) {
    try {
      const purged = await db.note.deleteMany({ where: { ...ownerWhere, deletedAt: { lt: cutoff } } });
      trashCount -= purged.count;
    } catch (error) {
      log.error('Could not remove expired trash', error);
    }
  }
  return trashCount;
}
