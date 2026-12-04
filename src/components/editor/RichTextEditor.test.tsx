// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { Editor } from '@tiptap/react';
import { RichTextEditor } from './RichTextEditor';

describe('RichTextEditor component', () => {
  let container: HTMLDivElement;
  let root: Root;
  let editor: Editor | null;
  const setEditor = (next: Editor | null) => { editor = next; };

  beforeEach(() => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('renders Markdown as rich text without reporting a change', async () => {
    const onChange = vi.fn();
    await act(async () => root.render(
      <RichTextEditor value={'# Heading\n\nThis is **bold**.'} onChange={onChange} onEditorChange={setEditor} />,
    ));
    expect(container.querySelector('h1')?.textContent).toBe('Heading');
    expect(container.querySelector('strong')?.textContent).toBe('bold');
    expect(onChange).not.toHaveBeenCalled();
  });

  it('reports a ticked checkbox as Markdown', async () => {
    const onChange = vi.fn();
    await act(async () => root.render(
      <RichTextEditor value="- [ ] buy milk" onChange={onChange} onEditorChange={setEditor} />,
    ));
    act(() => { container.querySelector<HTMLInputElement>('input[type=checkbox]')!.click(); });
    expect(onChange).toHaveBeenLastCalledWith('- [x] buy milk');
  });

  it('adopts an external value, such as a restored backup', async () => {
    const onChange = vi.fn();
    const render = (value: string) => act(async () => root.render(
      <RichTextEditor value={value} onChange={onChange} onEditorChange={setEditor} />,
    ));
    await render('old');
    await render('**restored**');
    expect(editor?.getText()).toBe('restored');
    expect(onChange).not.toHaveBeenCalled();
  });
});
