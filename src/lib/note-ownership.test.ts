import { describe, it, expect, vi } from 'vitest';
import { getNoteOwner, getNoteOwnerWhere, ownedNoteWhere } from './note-ownership';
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

    it('returns guestId where clause for guest session, excluding notes that moved to an account', () => {
      const where = getNoteOwnerWhere({ userId: null, guestId: 'guest_abc' });
      expect(where).toEqual({ userId: null, guestId: 'guest_abc' });
    });
  });

  describe('ownedNoteWhere', () => {
    it('finds one note by id only among the owner\'s notes', () => {
      expect(ownedNoteWhere('n1', { userId: 'u1', guestId: null })).toEqual({ id: 'n1', userId: 'u1' });
      expect(ownedNoteWhere('n1', { userId: null, guestId: 'g1' })).toEqual({ id: 'n1', userId: null, guestId: 'g1' });
    });
  });
});
