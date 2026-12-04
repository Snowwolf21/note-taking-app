'use client';

import { useEffect, useRef } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { Placeholder } from '@tiptap/extensions';
import { createEditorExtensions } from '@/lib/editor-extensions';

export interface RichTextEditorProps {
  /** Markdown. */
  value: string;
  onChange: (markdown: string) => void;
  onEditorChange?: (editor: Editor | null) => void;
  placeholder?: string;
}

export function RichTextEditor({
  value,
  onChange,
  onEditorChange,
  placeholder = 'Start writing…',
}: RichTextEditorProps) {
  const lastMarkdownRef = useRef(value);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const editor = useEditor({
    extensions: [...createEditorExtensions(), Placeholder.configure({ placeholder })],
    content: value,
    contentType: 'markdown',
    immediatelyRender: false,
    editorProps: {
      attributes: {
        class: 'rich-text-editor',
        role: 'textbox',
        'aria-multiline': 'true',
        'aria-label': 'Note content',
      },
    },
    onUpdate: ({ editor: current }) => {
      const markdown = current.getMarkdown().trim();
      if (markdown === lastMarkdownRef.current) return;
      lastMarkdownRef.current = markdown;
      onChangeRef.current(markdown);
    },
  });

  useEffect(() => {
    onEditorChange?.(editor);
    return () => onEditorChange?.(null);
  }, [editor, onEditorChange]);

  // Adopt changes made outside the editor, such as restoring a backup.
  useEffect(() => {
    if (!editor || value === lastMarkdownRef.current) return;
    lastMarkdownRef.current = value;
    editor.commands.setContent(value, { contentType: 'markdown', emitUpdate: false });
  }, [editor, value]);

  return <EditorContent editor={editor} />;
}
