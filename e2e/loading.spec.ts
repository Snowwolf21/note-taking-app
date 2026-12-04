import type { Page } from '@playwright/test';
import { test, expect, makeNote } from './mock-api';

/** Which of the heavy libraries the page has downloaded so far. */
function watchScripts(page: Page) {
  const pending: Promise<string>[] = [];
  page.on('response', (response) => {
    if (response.request().resourceType() === 'script') pending.push(response.text().catch(() => ''));
  });
  return async (marker: string) => (await Promise.all(pending)).some((source) => source.includes(marker));
}
const EDITOR = 'prosemirror-';
const AUTH_DIALOG = 'Create one now';

test('the note list loads without the editor or closed dialogs', async ({ page, api: _api }) => {
  const downloaded = watchScripts(page);
  await page.goto('/notes', { waitUntil: 'networkidle' });
  await expect(page.locator('#note-item-a')).toBeVisible();
  expect(await downloaded(EDITOR)).toBe(false);
  expect(await downloaded(AUTH_DIALOG)).toBe(false);

  await page.locator('#note-item-a').click();
  await expect(page.getByRole('textbox', { name: 'Note content' })).toContainText('Hello world');
  expect(await downloaded(EDITOR)).toBe(true);
});

test('pointing at a note fetches the editor before the click', async ({ page, api: _api }) => {
  const downloaded = watchScripts(page);
  await page.goto('/notes', { waitUntil: 'networkidle' });
  await page.locator('#note-item-a').hover();
  await expect.poll(() => downloaded(EDITOR)).toBe(true);
});

test('a failed editor download can be retried without losing the note', async ({ page, api: _api }) => {
  await page.goto('/notes', { waitUntil: 'networkidle' });
  await expect(page.locator('#note-item-a')).toBeVisible();
  await page.route('**/_next/static/chunks/**', (route) => route.abort());
  await page.locator('#note-item-a').click();
  await expect(page.getByText(/editor couldn.t be loaded/i)).toBeVisible();
  await page.unroute('**/_next/static/chunks/**');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('textbox', { name: 'Note content' })).toContainText('Hello world');
});

test('the list shows a preview and the editor opens the whole note', async ({ page, api }) => {
  const ending = 'the last line of a long note';
  api.notes.unshift(makeNote('long', 'Long note', `**Start** of the note. ${'More text. '.repeat(500)}${ending}`));
  const listResponse = page.waitForResponse((response) => /\/api\/notes\?/.test(response.url()));
  await page.goto('/notes');
  const { notes } = await (await listResponse).json();
  expect(notes[0]).not.toHaveProperty('content');

  const item = page.locator('#note-item-long');
  await expect(item).toContainText('Start of the note. More text.');
  await expect(item).not.toContainText(ending);

  await item.click();
  await expect(page.getByRole('textbox', { name: 'Note content' })).toContainText(ending);
});
