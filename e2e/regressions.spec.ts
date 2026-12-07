// Regressions: work is never lost or hidden.
import { test, expect } from './mock-api';
import { editor, item, openNote, typeAtEnd } from './editor-helpers';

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
