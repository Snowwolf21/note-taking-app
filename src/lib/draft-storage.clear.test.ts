// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { clearAllDraftBackups, saveDraftBackup } from './draft-storage';

it('signing out removes every note backup and nothing else', () => {
  for (const id of ['a', 'b', 'c']) saveDraftBackup(id, { title: id, content: 'private', tags: [] });
  localStorage.setItem('inkwell_color_theme', 'sepia');
  clearAllDraftBackups();
  expect(Object.keys(localStorage)).toEqual(['inkwell_color_theme']);
});
