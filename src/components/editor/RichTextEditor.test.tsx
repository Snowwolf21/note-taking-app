// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { RichTextEditor } from './RichTextEditor';

describe('RichTextEditor component', () => {
  let rootContainer: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    rootContainer = document.createElement('div');
    document.body.appendChild(rootContainer);
    root = createRoot(rootContainer);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    rootContainer.remove();
    vi.restoreAllMocks();
  });

  it('renders contentEditable canvas with formatted initial HTML from markdown', () => {
    const handleChange = vi.fn();
    act(() => {
      root.render(
        <RichTextEditor
          value={`# Heading Title\n\nThis is **bold** text.`}
          onChange={handleChange}
        />
      );
    });

    const editorEl = rootContainer.querySelector('[contenteditable="true"]') as HTMLDivElement;
    expect(editorEl).not.toBeNull();
    expect(editorEl.innerHTML).toContain('<h1>Heading Title</h1>');
    expect(editorEl.innerHTML).toContain('<strong>bold</strong>');
  });

  it('triggers onChange with converted markdown when contentEditable input occurs', () => {
    const handleChange = vi.fn();
    act(() => {
      root.render(
        <RichTextEditor
          value="Initial text"
          onChange={handleChange}
        />
      );
    });

    const editorEl = rootContainer.querySelector('[contenteditable="true"]') as HTMLDivElement;
    expect(editorEl).not.toBeNull();

    act(() => {
      editorEl.innerHTML = '<h2>New Title</h2><p>Updated *italic* content</p>';
      editorEl.dispatchEvent(new Event('input', { bubbles: true }));
    });

    expect(handleChange).toHaveBeenCalled();
    const lastCalledValue = handleChange.mock.calls[0][0];
    expect(lastCalledValue).toContain('## New Title');
    expect(lastCalledValue).toContain('*italic*');
  });
});
