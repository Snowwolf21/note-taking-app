import { test, expect } from '@playwright/test';

test.describe('Search and Filter Journeys', () => {
  test('filters notes by search term and synchronizes URL query', async ({ page }) => {
    await page.goto('/notes');

    const searchInput = page.getByPlaceholder(/search notes/i);
    await expect(searchInput).toBeVisible();

    // Type query
    await searchInput.fill('Architecture');

    // Wait for debounced search sync to update URL
    await expect(page).toHaveURL(/search=Architecture/);
  });

  test('clears search input cleanly', async ({ page }) => {
    await page.goto('/notes?search=Architecture');

    const searchInput = page.getByPlaceholder(/search notes/i);
    await expect(searchInput).toHaveValue('Architecture');

    // Clear search
    await searchInput.clear();
    await page.waitForTimeout(400);

    await expect(searchInput).toHaveValue('');
  });
});
