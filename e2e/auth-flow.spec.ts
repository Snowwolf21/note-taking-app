import { test, expect } from './mock-api';

test.describe('Authentication Journey', () => {
  test.beforeEach(async ({ api, page }) => {
    api.signedIn = false;
    await page.goto('/notes?modal=auth&mode=login');
  });

  test('opens the login dialog from its link', async ({ page }) => {
    await expect(page.getByRole('heading', { name: /sign in/i })).toBeVisible();
    await expect(page.getByLabel(/email/i)).toBeVisible();
    await expect(page.getByLabel('Password')).toBeVisible();
  });

  test('switches from login to registration', async ({ page }) => {
    await page.getByRole('button', { name: 'Create one now' }).click();
    await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
  });
});
