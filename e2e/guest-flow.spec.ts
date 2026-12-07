import { test, expect } from './mock-api';

test.describe('Guest User Journey', () => {
  test.beforeEach(({ api }) => { api.signedIn = false; });

  test('navigates from landing page into guest workspace', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('h1')).toContainText('Publish it everywhere');
    await page.getByRole('link', { name: 'Try without an account' }).first().click();
    await expect(page).toHaveURL(/\/notes/);
    await expect(page.getByRole('link', { name: /all notes/i })).toBeVisible();
  });

  test('toggles between edit and preview mode', async ({ page }) => {
    await page.goto('/notes/a');
    await page.getByRole('button', { name: 'Preview note' }).click();
    await expect(page.getByRole('textbox', { name: 'Note content' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Edit note' }).click();
    await expect(page.getByRole('textbox', { name: 'Note content' })).toBeVisible();
  });
});
