// Regressions: guests, signing in with guest notes, session expiry and mobile.
import type { Page } from '@playwright/test';
import { test, expect, makeNote } from './mock-api';
import { title, item, createButton, openNote, typeAtEnd } from './editor-helpers';

test.describe('Guests', () => {
  test.beforeEach(({ api }) => { api.signedIn = false; });

  test('can create a note without signing in', async ({ page, api }) => {
    await page.goto('/notes');
    await expect(item(page, 'a')).toBeVisible();
    await createButton(page).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await title(page).fill('Guest idea');
    await expect.poll(() => api.note('new1')?.title).toBe('Guest idea');
  });

  test('are not trapped after editing a note', async ({ page, api }) => {
    await openNote(page, 'a');
    await typeAtEnd(page, ' guest');
    await item(page, 'b').click();
    await expect(title(page)).toHaveValue('Second note');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(() => api.note('a')?.content).toBe('Hello world guest');
  });
});

test.describe('Signing in with guest notes', () => {
  const signUp = async (page: Page) => {
    await page.getByRole('dialog').getByLabel('Email address').fill('new@example.com');
    await page.getByRole('dialog').getByLabel('Password').fill('longpassword1');
    await page.getByRole('dialog').locator('button[type=submit]').click();
    // A new account is asked for the emailed code; it can be entered later.
    await page.getByRole('dialog').getByRole('button', { name: 'Later' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };

  test('does not duplicate notes the server already moved to the account', async ({ page, api }) => {
    api.signedIn = false;
    await page.goto('/notes/new');
    await title(page).fill('Guest idea');
    await expect(page).toHaveURL(/new1$/);
    await page.goto('/notes?modal=auth&mode=register');
    await signUp(page);
    await expect(item(page, 'new1')).toBeVisible();
    await page.waitForTimeout(500);
    expect(api.notes.filter((note) => note.title === 'Guest idea')).toHaveLength(1);
  });

  test('imports notes that only exist in the browser and shows them', async ({ page, api }) => {
    api.signedIn = false;
    await page.addInitScript((note) => {
      if (!localStorage.getItem('inkwell_guest_saved_notes')) {
        localStorage.setItem('inkwell_guest_saved_notes', JSON.stringify([note]));
      }
    }, makeNote('local-only', 'Local only', 'text'));
    await page.goto('/notes?modal=auth&mode=register');
    await expect(page.locator('#note-item-a')).toBeVisible();
    api.listDelayMs = 800; // The account's first list is answered before the import finishes.
    await signUp(page);
    await expect(page.getByRole('heading', { name: 'Local only' })).toBeVisible();
    expect(api.notes.filter((note) => note.title === 'Local only')).toHaveLength(1);
  });
});

test('session expiry explains itself and leaves a working workspace', async ({ page, api }) => {
  await page.clock.install();
  await page.goto('/notes');
  await expect(item(page, 'a')).toBeVisible();
  await page.clock.fastForward('16:00');
  await expect(page.getByRole('heading', { name: 'Your session has expired' })).toBeVisible();
  expect(api.signedIn).toBe(false);
  await expect(item(page, 'a')).toBeVisible();
});

test.describe('Mobile', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('a missing note explains itself and offers a way back', async ({ page, api: _api }) => {
    await page.goto('/notes/missing');
    await expect(page.getByText(/couldn.t find this note/i)).toBeVisible();
    await page.getByRole('button', { name: /back to notes/i }).click();
    await expect(item(page, 'a')).toBeVisible();
  });

  test('a note outside the loaded list opens from its link', async ({ page, api }) => {
    api.unlisted.add('a');
    await page.goto('/notes/a');
    await expect(title(page)).toHaveValue('First note');
  });

  test('archive and delete are visible without hover and touch sized', async ({ page, api: _api }) => {
    await page.goto('/notes');
    for (const name of ['Archive note', 'Move to trash']) {
      const button = page.getByRole('button', { name }).first();
      await expect(button).toBeVisible();
      expect(await button.evaluate((el) => getComputedStyle(el.parentElement!).opacity)).toBe('1');
      const box = (await button.boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(43.5);
    }
  });

  test('every editor control is at least 44px and nothing floats over it', async ({ page, api: _api }) => {
    await openNote(page, 'a');
    await page.waitForTimeout(700); // entrance animation
    const small = await page.locator('[aria-label="Note Editor View"] button').evaluateAll((buttons) =>
      buttons
        .map((button) => ({ name: button.getAttribute('aria-label') ?? button.textContent, box: button.getBoundingClientRect() }))
        .filter(({ box }) => box.width > 0 && Math.min(box.width, box.height) < 43.5)
        .map(({ name, box }) => `${name} ${box.width}x${box.height}`));
    expect(small).toEqual([]);
    await expect(page.getByRole('button', { name: /settings widget/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /zen mode/i })).toBeHidden();
  });
});
