import type { Extensions } from '@tiptap/core';
import { Marked } from 'marked';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { TableKit } from '@tiptap/extension-table';
import Image from '@tiptap/extension-image';

/**
 * Notes are Markdown, never HTML. Without this, text such as "<div>" in a note would be parsed as
 * an element and silently dropped the next time the note is saved.
 */
function createMarkdownParser() {
  const parser = new Marked();
  parser.use({ tokenizer: { html: () => undefined, tag: () => undefined } });
  return parser;
}

/** Everything the editor must understand so that opening and editing a note never drops Markdown. */
export function createEditorExtensions(): Extensions {
  return [
    StarterKit.configure({
      underline: false, // Markdown has no underline syntax.
      link: { openOnClick: false, defaultProtocol: 'https' },
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    TableKit,
    // Images further down a long note are fetched only as the reader scrolls to them, and decoding one
    // never holds up typing.
    Image.configure({ inline: true, HTMLAttributes: { loading: 'lazy', decoding: 'async' } }),
    // TipTap types this option as marked's global function but only uses the instance API.
    Markdown.configure({ marked: createMarkdownParser() as unknown as typeof import('marked').marked }),
  ];
}
