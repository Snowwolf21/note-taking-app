import { describe, it, expect, vi } from 'vitest';
import { getNoteOwner, getNoteOwnerWhere, ownsNote } from './note-ownership';
import type { UserSession } from './auth';

vi.mock('@/lib/auth', () => ({
  getOrCreateGuestId: vi.fn().mockResolvedValue('guest_test_token_abc123'),
}));

describe('Note Ownership Utilities', () => {
  const mockUser: UserSession = {
    id: 'user_uuid_101',
    email: 'user@example.com',
    fontTheme: 'sans',
    colorTheme: 'dark',
    emailVerified: true,
  };

  describe('getNoteOwner', () => {
    it('returns userId and null guestId when authenticated user is provided', async () => {
      const owner = await getNoteOwner(mockUser);
      expect(owner).toEqual({
        userId: 'user_uuid_101',
        guestId: null,
      });
    });

    it('returns guestId and null userId when user is null', async () => {
      const owner = await getNoteOwner(null);
      expect(owner).toEqual({
        userId: null,
        guestId: 'guest_test_token_abc123',
      });
    });
  });

  describe('getNoteOwnerWhere', () => {
    it('returns userId where clause for authenticated user', () => {
      const where = getNoteOwnerWhere({ userId: 'user_uuid_101', guestId: null });
      expect(where).toEqual({ userId: 'user_uuid_101' });
    });

    it('returns guestId where clause for guest session', () => {
      const where = getNoteOwnerWhere({ userId: null, guestId: 'guest_abc' });
      expect(where).toEqual({ guestId: 'guest_abc' });
    });
  });

  describe('ownsNote', () => {
    it('verifies ownership for authenticated user matching note.userId', () => {
      const owner = { userId: 'user_uuid_101', guestId: null };
      const matchingNote = { userId: 'user_uuid_101', guestId: null };
      const nonMatchingNote = { userId: 'other_user_202', guestId: null };

      expect(ownsNote(matchingNote, owner)).toBe(true);
      expect(ownsNote(nonMatchingNote, owner)).toBe(false);
    });

    it('verifies ownership for guest session matching note.guestId with null userId', () => {
      const guestOwner = { userId: null, guestId: 'guest_abc' };
      const matchingGuestNote = { userId: null, guestId: 'guest_abc' };
      const wrongGuestNote = { userId: null, guestId: 'guest_other' };
      const userOwnedNote = { userId: 'user_uuid_101', guestId: 'guest_abc' };

      expect(ownsNote(matchingGuestNote, guestOwner)).toBe(true);
      expect(ownsNote(wrongGuestNote, guestOwner)).toBe(false);
      expect(ownsNote(userOwnedNote, guestOwner)).toBe(false);
    });
  });
});
