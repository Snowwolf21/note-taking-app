// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { MarkdownPreview } from './MarkdownPreview';

describe('MarkdownPreview images', () => {
  it('load lazily, decode off the main path and keep their alt text', () => {
    const { container } = render(<MarkdownPreview content="before ![a chart](data:image/png;base64,AAAA) after" />);
    const image = container.querySelector('img')!;
    expect(image.getAttribute('loading')).toBe('lazy');
    expect(image.getAttribute('decoding')).toBe('async');
    expect(image.getAttribute('alt')).toBe('a chart');
    expect(image.className).toContain('max-w-full');
  });

  it('still drop script URLs', () => {
    const { container } = render(<MarkdownPreview content="![x](javascript:alert(1))" />);
    expect(container.querySelector('img')?.getAttribute('src') ?? '').not.toContain('javascript');
  });
});
