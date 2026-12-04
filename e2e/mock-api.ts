import { test as base, type Page } from '@playwright/test';
import { notePreview } from '../src/lib/note-preview';

export interface MockNote {
  id: string;
  title: string;
  content: string;
  tags: string[];
  isArchived: boolean;
  isDraft: boolean;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MockWrite {
  method: string;
  path: string;
  body: Partial<MockNote>;
}

export const makeNote = (id: string, title: string, content: string, extra: Partial<MockNote> = {}): MockNote => ({
  id,
  title,
  content,
  tags: ['Work'],
  isArchived: false,
  isDraft: false,
  deletedAt: null,
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-01-01T10:00:00.000Z',
  ...extra,
});

/**
 * In-memory stand-in for the API so browser tests never touch a real database.
 * PUT mirrors the real route: fields missing from the body keep their stored value.
 */
export class MockApi {
  writes: MockWrite[] = [];
  failWrites = false;
  /** Notes that exist on the server but are not on the first list page. */
  unlisted = new Set<string>();
  signedIn = true;
  /** A new account starts unverified; the code '123456' verifies it. */
  emailVerified = true;
  verificationCodesSent = 0;
  /** Delays list responses after they are computed, like a slow network. */
  listDelayMs = 0;
  notes: MockNote[] = [
    makeNote('a', 'First note', 'Hello world'),
    makeNote('b', 'Second note', 'Other text'),
    makeNote('t', 'Tasks', '- [ ] buy milk'),
    makeNote('z', 'Old note', 'Archived text', { isArchived: true }),
  ];
  private created = 0;

  note(id: string) {
    return this.notes.find((note) => note.id === id);
  }

  async install(page: Page) {
    await page.route('**/api/**', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const method = request.method();
      const json = (body: unknown, status = 200) =>
        route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
          .catch(() => undefined); // The page may have cancelled the request.

      if (url.pathname === '/api/auth/session/activity') return json({ success: true });
      if (url.pathname === '/api/account/settings') return json({ success: true });
      const user = () => ({ id: 'u1', email: 'test@example.com', name: 'Test User', colorTheme: 'dark', fontTheme: 'sans', emailVerified: this.emailVerified });
      if (url.pathname === '/api/account/email-verification') {
        this.verificationCodesSent++;
        return json({ message: 'We sent a code to test@example.com.' });
      }
      if (url.pathname === '/api/account/email-verification/confirm') {
        if (request.postDataJSON()?.code !== '123456') return json({ error: 'Invalid or expired verification code.' }, 400);
        this.emailVerified = true;
        return json({ user: user() });
      }
      if (url.pathname === '/api/auth/session' || url.pathname === '/api/account') {
        // Signing in or creating an account starts a session; DELETE ends it.
        if (method === 'POST') this.signedIn = true;
        if (method === 'POST' && url.pathname === '/api/account') this.emailVerified = false;
        if (method === 'DELETE') this.signedIn = false;
        return json({ user: this.signedIn ? user() : null });
      }
      if (url.pathname === '/api/social/accounts') return json({ accounts: [], configuredProviders: {} });
      if (url.pathname === '/api/auth/oauth/providers') return json({ providers: [] });

      const match = url.pathname.match(/^\/api\/(?:v\d\/)?notes(?:\/(.+))?$/);
      if (!match) return json({});
      const id = match[1];

      if (method === 'GET' && id) {
        const note = this.note(id);
        return note ? json({ note }) : json({ error: 'Note not found' }, 404);
      }
      if (method === 'GET') {
        const trash = url.searchParams.get('view') === 'trash';
        const drafts = url.searchParams.get('view') === 'drafts';
        const archived = url.searchParams.get('archived') === 'true';
        const search = (url.searchParams.get('search') ?? '').toLowerCase();
        const notes = this.notes.filter((note) =>
          !this.unlisted.has(note.id) &&
          Boolean(note.deletedAt) === trash &&
          (trash || (note.isDraft === drafts && (drafts || note.isArchived === archived))) &&
          `${note.title} ${note.content}`.toLowerCase().includes(search));
        const live = this.notes.filter((note) => !note.deletedAt);
        const counts = {
          all: live.filter((note) => !note.isDraft && !note.isArchived).length,
          archived: live.filter((note) => !note.isDraft && note.isArchived).length,
          drafts: live.filter((note) => note.isDraft).length,
          trash: this.notes.length - live.length,
        };
        if (this.listDelayMs) await new Promise((resolve) => setTimeout(resolve, this.listDelayMs));
        return json({
          // Like the real API, a list carries previews; the full text comes with the single note.
          notes: notes.map(({ content, ...summary }) => ({ ...summary, preview: notePreview(content) })),
          counts,
          pagination: { total: notes.length, limit: 50, hasMore: false, nextCursor: null, page: 1 },
        });
      }

      const body = (request.postDataJSON() ?? {}) as Partial<MockNote>;
      this.writes.push({ method, path: url.pathname, body });
      if (this.failWrites) return json({ error: 'Server unavailable' }, 500);

      if (method === 'POST') {
        const note = makeNote(`new${++this.created}`, '', '', {
          tags: [], ...body, updatedAt: new Date().toISOString(),
        });
        note.id = `new${this.created}`;
        this.notes.unshift(note);
        return json({ note });
      }
      const note = this.note(id!);
      if (!note) return json({ error: 'Note not found' }, 404);
      if (method === 'DELETE') {
        const permanent = url.searchParams.get('permanent') === 'true';
        if (permanent && !note.deletedAt) return json({ error: 'Move the note to the trash first' }, 409);
        if (permanent) this.notes = this.notes.filter((candidate) => candidate.id !== id);
        else note.deletedAt ??= new Date().toISOString();
        return json({ success: true });
      }
      if (method === 'PATCH' && 'restore' in body) {
        note.deletedAt = null;
        return json({ note });
      }
      if (note.deletedAt) return json({ error: 'This note is in the trash.' }, 409);
      Object.assign(note, body, { id, updatedAt: new Date().toISOString() });
      return json({ note });
    });
  }
}

export const test = base.extend<{ api: MockApi }>({
  api: async ({ page }, use) => {
    const api = new MockApi();
    await api.install(page);
    await use(api);
  },
});
export { expect } from '@playwright/test';
