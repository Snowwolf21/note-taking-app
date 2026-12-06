import type { Page } from '@playwright/test';
import { test, expect, makeNote } from './mock-api';

const editor = (page: Page) => page.getByRole('textbox', { name: 'Note content' });
const title = (page: Page) => page.getByLabel('Note title');
const search = (page: Page) => page.locator('input[type=search]');
const item = (page: Page, id: string) => page.locator(`#note-item-${id}`);
const createButton = (page: Page) => page.getByRole('button', { name: /^create (new )?note/i }).filter({ visible: true }).first();

async function openNote(page: Page, id: string, view = 'notes') {
  await page.goto(`/${view}`);
  await item(page, id).click();
  await expect(page).toHaveURL(new RegExp(`/${view}/${id}`));
  await expect(editor(page)).toBeVisible();
}

async function typeAtEnd(page: Page, text: string) {
  await editor(page).click();
  await page.keyboard.press('ControlOrMeta+End');
  await page.keyboard.press('End');
  await page.keyboard.type(text);
}

test.describe('Trust: work is never lost or hidden', () => {
  test('editing a note and leaving it does not turn it into a draft', async ({ page, api }) => {
    await openNote(page, 'a');
    await typeAtEnd(page, ' edited');
    await item(page, 'b').click();
    await expect.poll(() => api.note('a')?.content).toBe('Hello world edited');
    expect(api.note('a')?.isDraft).toBe(false);
    await expect(item(page, 'a')).toBeVisible();
  });

  test('editing an archived note keeps it archived', async ({ page, api }) => {
    await openNote(page, 'z', 'archived');
    await typeAtEnd(page, '!');
    await expect.poll(() => api.note('z')?.content).toBe('Archived text!');
    expect(api.note('z')).toMatchObject({ isArchived: true, isDraft: false });
  });

  test('ticking a checkbox is saved', async ({ page, api }) => {
    await openNote(page, 't');
    await editor(page).getByRole('checkbox').click();
    await expect.poll(() => api.note('t')?.content).toContain('- [x] buy milk');
  });

  test('a ticked checkbox shows a black tick that stands out in every theme', async ({ page, api }) => {
    await openNote(page, 't');
    const box = editor(page).getByRole('checkbox');
    await box.click();
    await expect.poll(() => api.note('t')?.content).toContain('- [x] buy milk'); // Saved, so the editor is settled.
    await expect(box).toBeChecked();
    for (const theme of ['dark', 'light', 'sepia', 'slate']) {
      await page.evaluate((name) => { document.documentElement.dataset.theme = name; }, theme);
      const style = await box.evaluate((element) => {
        const computed = getComputedStyle(element);
        return { image: computed.backgroundImage, fill: computed.backgroundColor };
      });
      expect(style.image, theme).toContain("stroke='%23000'");
      // WCAG contrast of the black tick against the box's fill.
      const channels = style.fill.match(/[\d.]+/g)!.map(Number);
      const [r, g, b] = style.fill.startsWith('color(') ? channels : channels.map((value) => value / 255);
      const linear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
      const contrast = (0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b) + 0.05) / 0.05;
      expect(contrast, `${theme}: tick contrast`).toBeGreaterThanOrEqual(4.5);
      const area = (await box.boundingBox())!;
      await page.screenshot({ path: `test-results/checkbox-${theme}.png`, clip: { x: area.x - 6, y: area.y - 6, width: 110, height: area.height + 12 } });
    }
  });

  test('a failed save is reported and recoverable after reload', async ({ page, api }) => {
    await openNote(page, 'a');
    api.failWrites = true;
    await typeAtEnd(page, ' precious');
    await expect(page.getByTestId('save-status')).toContainText(/not saved/i);
    await page.reload();
    await page.getByRole('button', { name: 'Restore' }).click();
    await expect(editor(page)).toContainText('Hello world precious');
  });

  test('undoing a delete restores the same note with its latest text', async ({ page, api }) => {
    await openNote(page, 'a');
    await typeAtEnd(page, ' latest');
    await page.getByRole('button', { name: 'Move to trash' }).first().click();
    await expect(page).toHaveURL(/\/notes$/);
    await expect(item(page, 'a')).toBeHidden();
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(editor(page)).toContainText('Hello world latest');
    expect(api.note('a')).toMatchObject({ content: 'Hello world latest', deletedAt: null });
    expect(api.writes.filter(({ method }) => method === 'POST')).toHaveLength(0);
  });

  test('a note is not deleted while its latest changes cannot be saved', async ({ page, api }) => {
    await openNote(page, 'a');
    api.failWrites = true;
    await typeAtEnd(page, ' precious');
    await page.getByRole('button', { name: 'Move to trash' }).first().click();
    await expect(page.getByText(/so the note was not deleted/)).toBeVisible();
    expect(api.writes.some(({ method }) => method === 'DELETE')).toBe(false);
    await expect(editor(page)).toContainText('Hello world precious');
  });

  test('a deleted note can be read in the trash and restored to where it was', async ({ page, api }) => {
    await page.goto('/archived');
    await page.getByRole('button', { name: 'Move to trash' }).click();
    await expect(item(page, 'z')).toBeHidden();
    await page.getByRole('link', { name: /^Trash/ }).click();
    await item(page, 'z').click();
    await expect(page.getByText('Archived text').last()).toBeVisible();
    await expect(editor(page)).toHaveCount(0);
    await page.getByRole('button', { name: 'Restore', exact: true }).click();
    await expect(page).toHaveURL(/\/archived\/z/);
    await expect(editor(page)).toContainText('Archived text');
    expect(api.note('z')).toMatchObject({ deletedAt: null, isArchived: true });
  });

  test('deleting forever needs a confirmation', async ({ page, api }) => {
    api.note('a')!.deletedAt = new Date().toISOString();
    await page.goto('/trash/a');
    const deleteForever = page.getByLabel('Deleted note').getByRole('button', { name: 'Delete forever' });
    await deleteForever.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    expect(api.note('a')).toBeTruthy();
    await deleteForever.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete forever' }).click();
    await expect(page).toHaveURL(/\/trash$/);
    await expect.poll(() => api.note('a')).toBeUndefined();
  });

  test('a note deleted forever leaves nothing behind that can reopen it', async ({ page, api }) => {
    api.note('a')!.deletedAt = new Date().toISOString();
    await page.goto('/trash/a');
    await page.getByLabel('Deleted note').getByRole('button', { name: 'Delete forever' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete forever' }).click();
    await expect(page).toHaveURL(/\/trash$/);

    // The server answers slowly, so anything shown at first comes from what the browser kept.
    await page.route(/\/api\/(v2\/)?notes\/a$/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.fallback();
    });
    await page.evaluate(() => {
      history.pushState(null, '', '/trash/a');
      dispatchEvent(new PopStateEvent('popstate'));
    });
    await page.waitForTimeout(500);
    await expect(page.getByLabel('Deleted note')).toHaveCount(0);
    await expect(page.getByText('First note')).toHaveCount(0);
    await expect(page.getByText(/couldn.t find this note/i)).toBeVisible();
  });

  test('an old link to a deleted note does not open it for editing', async ({ page, api }) => {
    api.note('a')!.deletedAt = new Date().toISOString();
    await page.goto('/notes/a');
    await expect(page.getByText(/In the trash\. Deleted forever on/)).toBeVisible();
    await expect(editor(page)).toHaveCount(0);
  });
});

test.describe('Core flow: writing is uninterrupted', () => {
  test('a slash can be typed in a note', async ({ page, api }) => {
    await openNote(page, 'a');
    await typeAtEnd(page, ' 1/2 cup');
    await expect(editor(page)).toContainText('Hello world 1/2 cup');
    await expect(search(page)).toHaveValue('');
    await expect.poll(() => api.note('a')?.content).toBe('Hello world 1/2 cup');
  });

  test('a new note stays open, focused and is created only once while autosaving', async ({ page, api }) => {
    await page.goto('/notes');
    await expect(item(page, 'a')).toBeVisible();
    await createButton(page).click();
    await title(page).fill('Fresh');
    await editor(page).click();
    await page.keyboard.type('body');
    await expect(page).toHaveURL(/\/notes\/new1$/);
    await page.keyboard.type(' continues');
    await expect(title(page)).toHaveValue('Fresh');
    await expect(editor(page)).toContainText('body continues');
    await expect.poll(() => api.note('new1')?.content).toBe('body continues');
    expect(api.writes.filter((write) => write.method === 'POST')).toHaveLength(1);
  });

  test('a note without a title is still saved', async ({ page, api }) => {
    await page.goto('/notes/new');
    await editor(page).click();
    await page.keyboard.type('just a thought');
    await expect.poll(() => api.note('new1')?.content).toBe('just a thought');
  });

  test('starting a second new note gives a blank editor', async ({ page, api }) => {
    await page.goto('/notes/new');
    await title(page).fill('One');
    await expect.poll(() => api.note('new1')?.title).toBe('One');
    await createButton(page).click();
    await expect(title(page)).toHaveValue('');
    await title(page).fill('Two');
    await expect.poll(() => api.note('new2')?.title).toBe('Two');
    expect(api.note('new1')?.title).toBe('One');
  });

  test('clearing search restores the full list', async ({ page, api: _api }) => {
    await page.goto('/notes');
    await search(page).fill('Second');
    await expect(page).toHaveURL(/search=Second/);
    await expect(item(page, 'a')).toBeHidden();
    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(item(page, 'a')).toBeVisible();
    await page.waitForTimeout(700);
    await expect(search(page)).toHaveValue('');
    await expect(page).not.toHaveURL(/search=/);
  });

  test('searching keeps the open note open', async ({ page, api: _api }) => {
    await openNote(page, 'a');
    await search(page).fill('Second');
    await expect(page).toHaveURL(/search=Second/);
    await expect(title(page)).toHaveValue('First note');
  });

  test('browser Back returns to the previous note', async ({ page, api: _api }) => {
    await openNote(page, 'a');
    await item(page, 'b').click();
    await expect(title(page)).toHaveValue('Second note');
    await page.goBack();
    await expect(title(page)).toHaveValue('First note');
  });

  test('there is no draft/save/publish decision for private notes', async ({ page, api: _api }) => {
    await openNote(page, 'a');
    await expect(page.getByRole('button', { name: /save as draft|^save note$|^publish note$/i })).toHaveCount(0);
  });

  test('existing drafts stay reachable and can be moved to notes', async ({ page, api }) => {
    api.notes.push(makeNote('d', 'Old draft', 'text', { isDraft: true }));
    await openNote(page, 'd', 'drafts');
    await page.getByRole('button', { name: 'Move to notes' }).click();
    await expect.poll(() => api.note('d')?.isDraft).toBe(false);
    await expect(page).toHaveURL(/\/notes\/d/);
    await expect(title(page)).toHaveValue('Old draft');
  });
});

test.describe('Visual details', () => {
  test('the Publish label uses the contrast colour of its button', async ({ page, api: _api }) => {
    await openNote(page, 'a');
    const colors = await page.getByRole('button', { name: 'Publish to social networks' }).evaluate((button) => {
      const probe = document.createElement('i');
      probe.style.color = 'var(--primary-contrast)';
      button.append(probe);
      return [getComputedStyle(button).color, getComputedStyle(probe).color];
    });
    expect(colors[0]).toBe(colors[1]);
  });

  test('preview keeps list markers and checkboxes on the same line as their text', async ({ page, api }) => {
    api.notes.push(makeNote('l', 'Lists', '- one\n\n- two\n\n- [ ] task'));
    await openNote(page, 'l');
    await page.getByRole('button', { name: 'Preview note' }).click();
    const rows = await page.locator('[aria-label="Note Editor View"] li').evaluateAll((items) => items.map((li) => ({
      position: getComputedStyle(li).listStylePosition,
      type: getComputedStyle(li).listStyleType,
      task: Boolean(li.querySelector('input')),
    })));
    expect(rows).toEqual([
      { position: 'outside', type: 'disc', task: false },
      { position: 'outside', type: 'disc', task: false },
      { position: 'outside', type: 'none', task: true },
    ]);
  });

  test('preview shows a ticked task with the same black tick, at full strength', async ({ page, api }) => {
    api.notes.push(makeNote('d', 'Done', '- [x] shipped'));
    await openNote(page, 'd');
    await page.getByRole('button', { name: 'Preview note' }).click();
    const box = page.locator('[aria-label="Note Editor View"] li input[type=checkbox]');
    await expect(box).toBeChecked();
    const style = await box.evaluate((element) => ({ image: getComputedStyle(element).backgroundImage, opacity: getComputedStyle(element).opacity }));
    expect(style).toEqual({ image: expect.stringContaining("stroke='%23000'"), opacity: '1' });
    const area = (await box.boundingBox())!;
    await page.screenshot({ path: 'test-results/checkbox-preview.png', clip: { x: area.x - 6, y: area.y - 6, width: 110, height: area.height + 12 } });
  });
});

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
