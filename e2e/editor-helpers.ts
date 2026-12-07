import type { Page } from '@playwright/test';
import { expect } from './mock-api';

/** Locators and steps shared by the regression specs. */

export const editor = (page: Page) => page.getByRole('textbox', { name: 'Note content' });
export const title = (page: Page) => page.getByLabel('Note title');
export const search = (page: Page) => page.locator('input[type=search]');
export const item = (page: Page, id: string) => page.locator(`#note-item-${id}`);
export const createButton = (page: Page) => page.getByRole('button', { name: /^create (new )?note/i }).filter({ visible: true }).first();

export async function openNote(page: Page, id: string, view = 'notes') {
  await page.goto(`/${view}`);
  await item(page, id).click();
  await expect(page).toHaveURL(new RegExp(`/${view}/${id}`));
  await expect(editor(page)).toBeVisible();
}

export async function typeAtEnd(page: Page, text: string) {
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('End');
  await page.keyboard.type(text);
}
