import { test, expect } from '@playwright/test';

test.describe('Authentication Journey', () => {
  test('opens and navigates login modal via query param', async ({ page }) => {
    await page.goto('/notes?modal=auth&mode=login');

    // Dialog should be displayed
    const authDialog = page.getByRole('dialog');
    await expect(authDialog).toBeVisible();
    await expect(page.getByRole('heading', { name: /sign in/i })).toBeVisible();

    // Verify email and password input existence
    await expect(page.getByLabel(/email/i)).toBeVisible();
    await expect(page.getByLabel(/password/i)).toBeVisible();
  });

  test('switches between Login and Registration tabs', async ({ page }) => {
    await page.goto('/notes?modal=auth&mode=login');

    const registerTab = page.getByRole('button', { name: /create account/i }).or(page.getByRole('button', { name: /register/i }));
    if (await registerTab.isVisible()) {
      await registerTab.click();
      await expect(page.getByRole('heading', { name: /create account|register|sign up/i })).toBeVisible();
    }
  });
});
