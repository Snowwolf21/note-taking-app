import type { Page } from '@playwright/test';
import { test, expect } from './mock-api';

const dialog = (page: Page) => page.getByRole('dialog');
const openLogin = (page: Page) => page.goto('/notes?modal=auth&mode=login');

const ENDPOINTS = {
  login: ['POST', '**/api/auth/session'],
  'forgot-password': ['POST', '**/api/account/password-reset'],
  'reset-password': ['POST', '**/api/account/password-reset/confirm'],
} as const;

async function answerAuth(page: Page, action: keyof typeof ENDPOINTS, status: number, body: object) {
  const [method, url] = ENDPOINTS[action];
  await page.route(url, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    return route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  });
}

async function openResetCode(page: Page) {
  await answerAuth(page, 'forgot-password', 200, {});
  await openLogin(page);
  await dialog(page).getByRole('button', { name: 'Forgot password?' }).click();
  await dialog(page).getByLabel('Email address').fill('me@example.com');
  await dialog(page).getByRole('button', { name: 'Send reset code' }).click();
  await expect(dialog(page).getByLabel('6-digit code')).toBeVisible();
}

test.describe('Account forms', () => {
  test.beforeEach(({ api }) => { api.signedIn = false; });

  test('every field is found by its visible label', async ({ page, api }) => {
    await openLogin(page);
    await dialog(page).getByRole('button', { name: 'Create one now' }).click();
    for (const label of ['Full name (optional)', 'Email address', 'Password']) {
      await expect(dialog(page).getByLabel(label)).toBeVisible();
    }
    await openResetCode(page);
    await expect(dialog(page).getByLabel('New password')).toBeVisible();
    api.signedIn = true;
    await page.goto('/notes?modal=auth&mode=changePassword');
    for (const label of ['Current password', 'New password']) await expect(dialog(page).getByLabel(label)).toBeVisible();
  });

  test('a rejected login is announced and keeps what was typed', async ({ page }) => {
    await answerAuth(page, 'login', 401, { error: 'Invalid email or password.' });
    await openLogin(page);
    await dialog(page).getByLabel('Email address').fill('me@example.com');
    await dialog(page).getByLabel('Password').fill('wrong-password');
    await dialog(page).getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(dialog(page).getByRole('alert')).toHaveText('Invalid email or password.');
    await expect(dialog(page).getByLabel('Email address')).toHaveValue('me@example.com');
    await expect(dialog(page).getByLabel('Password')).toHaveValue('wrong-password');
  });

  test('losing the connection is explained in plain words', async ({ page }) => {
    await openLogin(page);
    await dialog(page).getByLabel('Email address').fill('me@example.com');
    await dialog(page).getByLabel('Password').fill('secret123');
    await page.route('**/api/auth/session', (route) => route.abort());
    await dialog(page).getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(dialog(page).getByRole('alert')).toHaveText(/check your connection/i);
    await expect(dialog(page).getByLabel('Email address')).toHaveValue('me@example.com');
  });

  test('a wrong reset code shows only the error and keeps the input', async ({ page }) => {
    await openResetCode(page);
    await answerAuth(page, 'reset-password', 400, { error: 'Invalid or expired password reset code.' });
    await dialog(page).getByLabel('6-digit code').fill('000000');
    await dialog(page).getByLabel('New password').fill('newsecret');
    await dialog(page).getByRole('button', { name: 'Save new password' }).click();
    await expect(dialog(page).getByRole('alert')).toHaveText('Invalid or expired password reset code.');
    await expect(dialog(page).getByText(/code has been sent/)).toHaveCount(0);
    await expect(dialog(page).getByLabel('6-digit code')).toHaveValue('000000');
    await expect(dialog(page).getByLabel('New password')).toHaveValue('newsecret');
  });

  for (const height of [568, 400]) {
    test(`everything stays reachable on a 375x${height} screen`, async ({ page, api }) => {
      await page.setViewportSize({ width: 375, height });
      const expectReachable = async (name: string) => {
        for (const button of [dialog(page).getByRole('button', { name: /^Close/ }), dialog(page).getByRole('button', { name, exact: true })]) {
          await button.scrollIntoViewIfNeeded();
          await expect(button).toBeInViewport({ ratio: 1 });
        }
      };
      await openLogin(page);
      await dialog(page).getByRole('button', { name: 'Create one now' }).click();
      await expectReachable('Sign in here');
      await openResetCode(page);
      await expectReachable('Back to sign in');
      api.signedIn = true;
      await page.goto('/notes?modal=auth&mode=changePassword');
      await expectReachable('Update password');
    });
  }
});

test.describe('Email verification', () => {
  test('a new account is asked for the emailed code, and a wrong code keeps the dialog open', async ({ page, api }) => {
    api.signedIn = false;
    await page.goto('/notes?modal=auth&mode=register');
    await dialog(page).getByLabel('Email address').fill('new@example.com');
    await dialog(page).getByLabel('Password').fill('longpassword1');
    await dialog(page).getByRole('button', { name: 'Create account' }).click();

    await expect(dialog(page).getByRole('heading', { name: 'Verify your email' })).toBeVisible();
    await expect(dialog(page).getByText('test@example.com')).toBeVisible();
    await dialog(page).getByLabel('Verification code').fill('000000');
    await dialog(page).getByRole('button', { name: 'Verify email' }).click();
    await expect(dialog(page).getByRole('alert')).toHaveText('Invalid or expired verification code.');

    await dialog(page).getByRole('button', { name: 'Send a new code' }).click();
    await expect(dialog(page).getByText('We sent a code to test@example.com.')).toBeVisible();
    expect(api.verificationCodesSent).toBe(1);

    await dialog(page).getByLabel('Verification code').fill('123456');
    await dialog(page).getByRole('button', { name: 'Verify email' }).click();
    await expect(dialog(page).getByText('Email verified. Thank you!')).toBeVisible();
    await expect(dialog(page)).toHaveCount(0);
    expect(api.emailVerified).toBe(true);
  });

  test('the account menu offers verification until the email is verified', async ({ page, api }) => {
    api.emailVerified = false;
    await page.goto('/notes');
    await page.getByRole('button', { name: 'User profile and account options' }).click();
    await page.getByRole('menuitem', { name: 'Verify email' }).or(page.getByRole('button', { name: 'Verify email' })).click();
    await dialog(page).getByLabel('Verification code').fill('123456');
    await dialog(page).getByRole('button', { name: 'Verify email' }).click();
    await expect(dialog(page)).toHaveCount(0);

    await page.getByRole('button', { name: 'User profile and account options' }).click();
    await expect(page.getByRole('menuitem', { name: 'Change Password' }).or(page.getByRole('button', { name: 'Change Password' }))).toBeVisible();
    await expect(page.getByText('Verify email')).toHaveCount(0);
  });
});

test.describe('Password rule', () => {
  test('sign-up and reset forms ask for 8 characters before sending anything', async ({ page, api }) => {
    api.signedIn = false;
    let sent = 0;
    page.on('request', (request) => { if (request.method() === 'POST' && /\/api\/account/.test(request.url())) sent++; });

    await page.goto('/notes?modal=auth&mode=register');
    await dialog(page).getByLabel('Email address').fill('new@example.com');
    await dialog(page).getByLabel('Password').fill('seven77');
    await dialog(page).getByRole('button', { name: 'Create account' }).click();
    await expect(dialog(page).getByText('Password must be at least 8 characters.')).toBeVisible();
    expect(sent).toBe(0);

    await openResetCode(page);
    sent = 0;
    await dialog(page).getByLabel('6-digit code').fill('123456');
    await dialog(page).getByLabel('New password').fill('seven77');
    await dialog(page).getByRole('button', { name: 'Save new password' }).click();
    await expect(dialog(page).getByRole('alert')).toHaveText('Password must be at least 8 characters.');
    expect(sent).toBe(0);
  });
});
