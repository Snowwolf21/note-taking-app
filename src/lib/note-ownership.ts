import type { Note } from '@prisma/client';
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

export function getNoteOwnerWhere(owner: NoteOwner) {
  return owner.userId
    ? { userId: owner.userId }
    : { guestId: owner.guestId as string };
}

export function ownsNote(
  note: Pick<Note, 'userId'> & { guestId: string | null },
  owner: NoteOwner
): boolean {
  return owner.userId
    ? note.userId === owner.userId
    : note.userId === null && note.guestId === owner.guestId;
}
