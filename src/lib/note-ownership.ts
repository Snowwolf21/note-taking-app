import type { UserSession } from '@/lib/auth';
import { getOrCreateGuestId } from '@/lib/auth';

export type NoteOwner =
  | { userId: string; guestId: null }
  | { userId: null; guestId: string };

export async function getNoteOwner(user: UserSession | null): Promise<NoteOwner> {
  return user
    ? { userId: user.id, guestId: null }
    : { userId: null, guestId: await getOrCreateGuestId() };
}

/**
 * The rows `owner` may see. Every note query includes it, so a note that is not theirs is never even loaded:
 * nothing depends on a later check being remembered. A guest's notes are the ones with their guestId and no
 * account: notes that moved to an account are no longer theirs.
 */
export function getNoteOwnerWhere(owner: NoteOwner) {
  return owner.userId
    ? { userId: owner.userId }
    : { userId: null, guestId: owner.guestId as string };
}

/** One note, only if `owner` owns it. */
export function ownedNoteWhere(id: string, owner: NoteOwner) {
  return { id, ...getNoteOwnerWhere(owner) };
}
