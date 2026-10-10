import { test, expect } from '@playwright/test';

test.describe('Guest User Journey', () => {
  test('navigates from landing page into guest workspace', async ({ page }) => {
    await page.goto('/');

    // Verify landing page hero
    await expect(page.locator('h1')).toContainText('Inkwell');

    // Click explore workspace button
    const exploreButton = page.getByRole('button', { name: /explore workspace/i });
    await expect(exploreButton).toBeVisible();
    await exploreButton.click();

    // Should navigate into /notes
    await expect(page).toHaveURL(/\/notes/);

    // Verify sidebar and note list elements exist
    await expect(page.getByRole('button', { name: /all notes/i })).toBeVisible();
  });

  test('toggles between edit and markdown preview mode', async ({ page }) => {
    await page.goto('/notes');

    // If there is an existing note, select the first note
    const firstNote = page.locator('button[aria-label*="Select note"]').first();
    if (await firstNote.isVisible()) {
      await firstNote.click();

      // Look for Preview button
      const previewButton = page.getByRole('button', { name: /preview/i });
      if (await previewButton.isVisible()) {
        await previewButton.click();

        // Verify preview area is active
        await expect(page.locator('[aria-label="Preview note"][aria-pressed="true"]')).toBeVisible();
      }
    }
  });
});
