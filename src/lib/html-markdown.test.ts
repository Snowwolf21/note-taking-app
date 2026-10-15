// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { markdownToHtml, htmlToMarkdown } from './html-markdown';

describe('Bidirectional Markdown & HTML Serializer', () => {
  describe('markdownToHtml', () => {
    it('converts headings into semantic heading tags', () => {
      const md = '# Main Title\n## Subtitle\n### Section';
      const html = markdownToHtml(md);
      expect(html).toContain('<h1>Main Title</h1>');
      expect(html).toContain('<h2>Subtitle</h2>');
      expect(html).toContain('<h3>Section</h3>');
    });

    it('converts inline bold and italic formatting', () => {
      const md = 'This is **bold** and this is *italic*.';
      const html = markdownToHtml(md);
      expect(html).toContain('<strong>bold</strong>');
      expect(html).toContain('<em>italic</em>');
    });

    it('converts bullet lists and task lists', () => {
      const md = '- Item 1\n- Item 2\n- [ ] Task incomplete\n- [x] Task done';
      const html = markdownToHtml(md);
      expect(html).toContain('<li>Item 1</li>');
      expect(html).toContain('<li>Item 2</li>');
      expect(html).toContain('<input type="checkbox"');
      expect(html).toContain('checked');
    });

    it('converts code blocks and inline code', () => {
      const md = 'Inline `code` here.\n```\nconst x = 1;\n```';
      const html = markdownToHtml(md);
      expect(html).toContain('<code>code</code>');
      expect(html).toContain('<pre><code>const x = 1;</code></pre>');
    });
  });

  describe('htmlToMarkdown', () => {
    it('converts HTML headings back to markdown headings', () => {
      const html = '<h1>Main Title</h1><p>Some paragraph</p><h2>Subtitle</h2>';
      const md = htmlToMarkdown(html);
      expect(md).toContain('# Main Title');
      expect(md).toContain('Some paragraph');
      expect(md).toContain('## Subtitle');
    });

    it('converts visual bold, italic, and code tags back to markdown syntax', () => {
      const html = '<p>This is <strong>bold</strong> and <em>italic</em> with <code>code</code>.</p>';
      const md = htmlToMarkdown(html);
      expect(md).toBe('This is **bold** and *italic* with `code`.');
    });

    it('converts visual task lists back to markdown checkboxes', () => {
      const html = '<ul class="task-list"><li data-task="true"><input type="checkbox" /> <span>Buy milk</span></li><li data-task="true"><input type="checkbox" checked /> <span>Walk dog</span></li></ul>';
      const md = htmlToMarkdown(html);
      expect(md).toContain('- [ ] Buy milk');
      expect(md).toContain('- [x] Walk dog');
    });
  });

  describe('Round-trip fidelity', () => {
    it('preserves formatted content through markdown -> html -> markdown', () => {
      const original = '# Project Plan\n\n**Urgent goals:**\n- [ ] Design mockup\n- [x] Setup repo\n\n> Stay focused.';
      const html = markdownToHtml(original);
      const restored = htmlToMarkdown(html);

      expect(restored).toContain('# Project Plan');
      expect(restored).toContain('**Urgent goals:**');
      expect(restored).toContain('- [ ] Design mockup');
      expect(restored).toContain('- [x] Setup repo');
      expect(restored).toContain('> Stay focused.');
    });
  });
});
