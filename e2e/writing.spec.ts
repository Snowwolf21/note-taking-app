// Regressions: writing is uninterrupted, and visual details hold.
import { test, expect, makeNote } from './mock-api';
import { editor, title, search, item, createButton, openNote, typeAtEnd } from './editor-helpers';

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
