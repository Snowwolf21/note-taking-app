import { cookies } from 'next/headers';
import type { User } from '@prisma/client';
import { db } from '@/lib/db';
import { INITIAL_DEMO_NOTES } from '@/lib/demo-notes';
import { GUEST_COOKIE_NAME } from '@/lib/session-constants';

/** The user fields the client receives after signing in. */
export function toAuthUser(
  user: Pick<User, 'id' | 'email' | 'fontTheme' | 'colorTheme'> & { name?: string | null },
) {
  return {
    id: user.id,
    email: user.email,
    name: user.name ?? null,
    fontTheme: user.fontTheme,
    colorTheme: user.colorTheme,
  };
}

/** Moves the notes written in this browser's guest session into the account. Returns how many moved. */
export async function claimGuestNotes(userId: string): Promise<number> {
  const guestId = (await cookies()).get(GUEST_COOKIE_NAME)?.value;
  if (!guestId) return 0;
  const { count } = await db.note.updateMany({
    where: { guestId, userId: null },
    data: { userId, guestId: null },
  });
  return count;
}

export async function seedDemoNotes(userId: string): Promise<void> {
  await db.note.createMany({
    data: INITIAL_DEMO_NOTES.map((demoNote) => ({
      userId,
      title: demoNote.title,
      content: demoNote.content,
      tags: JSON.stringify(demoNote.tags),
      isArchived: demoNote.isArchived,
    })),
  });
}
