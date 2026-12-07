import type { Page } from '@playwright/test';
import { test, expect } from './mock-api';

/** Names and sizes of visible controls under 44px, looking only at the dialog when one is open. */
const smallControls = (page: Page) => page.evaluate(() => {
  const isVisible = (element: Element) => {
    const box = element.getBoundingClientRect();
    return box.width > 0 && box.height > 0 && box.right > 0 && getComputedStyle(element).visibility !== 'hidden' && !element.closest('[inert]');
  };
  const root = [...document.querySelectorAll('[role=dialog]')].filter(isVisible).at(-1) ?? document;
  return [...root.querySelectorAll('button, a[href], input:not([type=checkbox])')]
    .filter((element) => isVisible(element) && !element.closest('nextjs-portal'))
    .map((element) => ({ name: element.getAttribute('aria-label') ?? element.textContent?.trim(), box: element.getBoundingClientRect() }))
    .filter(({ box }) => Math.min(box.width, box.height) < 43.5)
    .map(({ name, box }) => `${name} ${Math.round(box.width)}x${Math.round(box.height)}`);
});

test.describe('On a 375px phone', () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  const screens: Record<string, (page: Page) => Promise<unknown>> = {
    landing: (page) => page.goto('/'),
    login: (page) => page.goto('/notes?modal=auth&mode=login'),
    'forgot password': async (page) => {
      await page.goto('/notes?modal=auth&mode=login');
      await page.getByRole('button', { name: 'Forgot password?' }).click();
    },
    settings: (page) => page.goto('/notes?modal=settings'),
    'note list': (page) => page.goto('/notes'),
    'account menu': async (page) => {
      await page.goto('/notes');
      await page.getByRole('button', { name: 'Open sidebar drawer' }).click();
      await page.getByRole('button', { name: /guest user menu/i }).click();
    },
    editor: (page) => page.goto('/notes/a'),
    'link form': async (page) => {
      await page.goto('/notes/a');
      await page.getByRole('button', { name: 'Add link' }).click();
    },
    'empty trash': (page) => page.goto('/trash'),
    'missing note': (page) => page.goto('/notes/missing'),
    'missing page': (page) => page.goto('/no-such-page'),
  };
  for (const [name, open] of Object.entries(screens)) {
    test(`controls are at least 44px: ${name}`, async ({ page, api }) => {
      api.signedIn = false;
      await open(page);
      await page.waitForTimeout(900); // entrance animations
      expect(await smallControls(page)).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    });
  }

  test('a long message is fully readable', async ({ page, api }) => {
    await page.goto('/notes/a');
    const editor = page.getByRole('textbox', { name: 'Note content' });
    await expect(editor).toBeVisible();
    api.failWrites = true;
    await editor.click();
    await page.keyboard.type('x');
    await page.getByRole('button', { name: 'Back to note list' }).click();
    const message = page.getByText(/A note could not be saved/);
    await expect(message).toBeVisible();
    await page.waitForTimeout(500);
    expect(await message.evaluate((el) => {
      const box = el.closest('[role=status]')!.getBoundingClientRect();
      return el.scrollWidth <= el.clientWidth && box.left >= 0 && box.right <= innerWidth;
    })).toBe(true);
  });
});

test.describe('Navigation uses real links', () => {
  test('views, tags and notes have addresses and still switch without a reload', async ({ page, api: _api }) => {
    await page.goto('/notes');
    await expect(page.getByRole('link', { name: /^Archived Notes/ })).toHaveAttribute('href', '/archived');
    await expect(page.getByRole('link', { name: /^#Work/ })).toHaveAttribute('href', '/notes?tag=Work');
    await expect(page.locator('#note-item-a')).toHaveAttribute('href', '/notes/a');
    await page.evaluate(() => { (window as unknown as { marker: boolean }).marker = true; });
    await page.getByRole('link', { name: /^Trash/ }).click();
    await expect(page).toHaveURL(/\/trash$/);
    await expect(page.getByRole('link', { name: /^Trash/ })).toHaveAttribute('aria-current', 'page');
    expect(await page.evaluate(() => (window as unknown as { marker?: boolean }).marker)).toBe(true);
  });

  test('a note can be opened in a new tab', async ({ page, context, api: _api }) => {
    await page.goto('/notes');
    const newTab = context.waitForEvent('page');
    await page.locator('#note-item-a').click({ modifiers: ['ControlOrMeta'] });
    expect((await newTab).url()).toContain('/notes/a');
    await expect(page).toHaveURL(/\/notes$/);
  });

  test('the landing page links to the workspace', async ({ page, api }) => {
    api.signedIn = false;
    await page.goto('/');
    await expect(page.getByRole('link', { name: 'Try without an account' }).first()).toHaveAttribute('href', '/notes');
  });
});

test('the workspace has one main area and says which theme is selected', async ({ page, api: _api }) => {
  await page.goto('/notes');
  await expect(page.getByRole('main')).toHaveCount(1);
  await page.goto('/notes?modal=settings');
  await expect(page.getByRole('button', { name: /^Dark Mode/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /^Light Mode/ })).toHaveAttribute('aria-pressed', 'false');
});

test('messages follow the theme', async ({ page, api: _api }) => {
  await page.addInitScript(() => localStorage.setItem('inkwell_color_theme', 'light'));
  await page.route('**/api/auth/session', (route) => route.fulfill({ json: { user: null } }));
  await page.goto('/notes');
  await page.getByRole('button', { name: 'Move to trash' }).first().click({ force: true });
  const toast = page.getByRole('status').filter({ hasText: 'Moved to trash' });
  await expect(toast).toHaveCSS('background-color', 'rgb(255, 255, 255)');
});
