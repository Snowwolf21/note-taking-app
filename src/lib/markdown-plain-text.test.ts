import { describe, expect, it } from 'vitest';
import { markdownToPlainText } from './markdown-plain-text';

describe('markdownToPlainText', () => {
  it.each([
    ['# Title\n\n**bold** and *italic* ~~gone~~', 'Title\n\nbold and italic gone'],
    ['- [ ] milk\n- [x] eggs\n- bread', '☐ milk\n☑ eggs\n• bread'],
    ['[site](https://x.com) [https://x.com](https://x.com)', 'site (https://x.com) https://x.com'],
    ['a\\_b \\*c\\* 5 &lt; 6 &amp; 7', 'a_b *c* 5 < 6 & 7'],
    ['use `a_b_c` and snake_case_name', 'use a_b_c and snake_case_name'],
    ['```ts\nconst a = "**x**";\n```', 'const a = "**x**";'],
    ['2 * 3 * 4', '2 * 3 * 4'],
    ['| a | b |\n| --- | --- |\n| 1 | 2 |', '| a | b |\n| 1 | 2 |'],
  ])('%j', (markdown, expected) => {
    expect(markdownToPlainText(markdown)).toBe(expected);
  });
});
