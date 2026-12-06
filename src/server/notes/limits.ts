import type { NextResponse } from 'next/server';
import { createErrorResponse } from '@/lib/api-response';
import type { NoteOwner } from '@/lib/note-ownership';
import { logger } from '@/lib/logger';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

/**
 * Notes need no account, and a request without cookies is a brand-new guest, so limits by owner alone are
 * dodged by dropping the cookie. Each limit is therefore also kept per network address, which a script cannot
 * shed as easily. The numbers sit well above real use: autosave sends at most one save every 800 ms.
 */
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export const NOTE_LIMITS = {
  /** Edits, archive, trash, restore and delete: about three times continuous typing. */
  writesPerOwner: { limit: 240, windowMs: MINUTE },
  writesPerAddress: { limit: 600, windowMs: MINUTE },
  /** New notes. */
  createsPerOwner: { limit: 30, windowMs: MINUTE },
  guestCreatesPerAddress: { limit: 100, windowMs: HOUR },
  /** Sample notes for a first visit: past this, new guests from one address start with an empty notebook. */
  guestSeedsPerAddress: { limit: 20, windowMs: HOUR },
} as const;

/** A guest's notebook is bounded; an account has no such cap. */
export const GUEST_NOTE_CAP = 200;

const ownerKey = (owner: NoteOwner) => owner.userId ? `user:${owner.userId}` : `guest:${owner.guestId}`;

function tooMany(requestId: string | undefined, windowMs: number, message: string): NextResponse {
  const response = createErrorResponse(message, 429, requestId);
  response.headers.set('Retry-After', String(Math.ceil(windowMs / 1000)));
  return response;
}

/** null when the write may go ahead; otherwise the 429 to send. */
export async function limitNoteWrite(req: Request, owner: NoteOwner, kind: 'create' | 'change', requestId?: string): Promise<NextResponse | null> {
  const address = getClientIp(req);
  const checks: [string, { limit: number; windowMs: number }][] = [
    [`notes-write:${ownerKey(owner)}`, NOTE_LIMITS.writesPerOwner],
    [`notes-write:ip:${address}`, NOTE_LIMITS.writesPerAddress],
  ];
  if (kind === 'create') {
    checks.push([`notes-create:${ownerKey(owner)}`, NOTE_LIMITS.createsPerOwner]);
    if (!owner.userId) checks.push([`notes-create:guest-ip:${address}`, NOTE_LIMITS.guestCreatesPerAddress]);
  }
  for (const [key, window] of checks) {
    let allowed: boolean;
    try {
      allowed = await checkRateLimit(key, window);
    } catch (error) {
      // Unlike sign-in, where an unchecked attempt is the danger, here losing someone's work is: if the limiter's
      // store is down, the write goes ahead. Ownership is still enforced on every query.
      logger.error('Note rate limit unavailable; allowing the write', error, { module: 'notes/limits' });
      return null;
    }
    if (!allowed) {
      return tooMany(requestId, window.windowMs, `Too many changes too quickly. Please wait ${window.windowMs >= HOUR ? 'an hour' : 'a minute'} and try again.`);
    }
  }
  return null;
}

/** Whether a first-time guest from this address gets the sample notes. */
export async function maySeedGuest(req: Request): Promise<boolean> {
  // Sample notes are a nicety: when the limit cannot be checked, the guest starts with an empty notebook.
  return checkRateLimit(`notes-seed:ip:${getClientIp(req)}`, NOTE_LIMITS.guestSeedsPerAddress).catch(() => false);
}
