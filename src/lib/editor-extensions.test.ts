// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { Editor } from '@tiptap/core';
import { createEditorExtensions } from './editor-extensions';

const open = (markdown: string) =>
  new Editor({ extensions: createEditorExtensions(), content: markdown, contentType: 'markdown' });

describe('Markdown survives opening and saving in the editor', () => {
  it.each([
    '# One\n\n#### Four\n\ntext',
    '- one\n  - nested\n    - deep\n- two',
    '3. three\n4. four',
    '- [ ] a\n- [x] b\n  - [ ] c',
    '```tsx\nconst a = 1;\n\nreturn <ul>{x}</ul>;\n```',
    '~~s~~ **b** *i* `c` [l](https://x.com)',
    '> q\n> r\n\nafter',
    'text ![alt](https://x.com/a.png) more',
    '---',
  ])('%j', (markdown) => {
    expect(open(markdown).getMarkdown().trim()).toBe(markdown);
  });

  it('loads images lazily without changing the saved Markdown', () => {
    const editor = open('text ![alt](https://x.com/a.png) more');
    expect(editor.getHTML()).toMatch(/<img[^>]*loading="lazy"/);
    expect(editor.getHTML()).toMatch(/<img[^>]*decoding="async"/);
    expect(editor.getMarkdown().trim()).toBe('text ![alt](https://x.com/a.png) more');
  });

  it('keeps tables as tables', () => {
    const editor = open('| a | b |\n|---|---|\n| 1 | **2** |');
    expect(editor.getHTML()).toContain('<table');
    expect(editor.getMarkdown()).toMatch(/\| a +\| b +\|\n\| -+ \| -+ \|\n\| 1 +\| \*\*2\*\* \|/);
  });

  it.each(['<div>hello</div>', 'before\n\n<section>\nblock\n</section>', 'x <script>alert(1)</script> y', '<img src=x onerror=alert(1)>'])(
    'treats HTML as text instead of dropping it: %j',
    (markdown) => {
      const editor = open(markdown);
      expect(editor.getText().replace(/\s+/g, '')).toBe(markdown.replace(/\s+/g, ''));
      expect(open(editor.getMarkdown()).getText()).toBe(editor.getText());
    },
  );

  it('does not turn javascript: URLs into links', () => {
    expect(open('[bad](javascript:alert(1))').getHTML()).not.toContain('href="javascript');
  });
});
