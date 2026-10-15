'use client';

import React, { useEffect, useRef, useCallback } from 'react';
import { markdownToHtml, htmlToMarkdown } from '@/lib/html-markdown';

export interface RichTextEditorProps {
  value: string;
  onChange: (newValue: string) => void;
  editorRef?: React.RefObject<HTMLDivElement | null>;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
}

export function RichTextEditor({
  value,
  onChange,
  editorRef: externalRef,
  placeholder = 'Type your notes here... Word-style visual formatting is supported.',
  className = '',
  disabled = false,
}: RichTextEditorProps) {
  const internalRef = useRef<HTMLDivElement | null>(null);
  const activeEditorRef = externalRef || internalRef;
  const lastMarkdownRef = useRef<string | null>(null);
  const isComposingRef = useRef(false);

  // Sync external markdown changes into editor innerHTML when note changes
  useEffect(() => {
    if (!activeEditorRef.current) return;

    // Only update DOM if the external value differs from current editor markdown
    if (value !== lastMarkdownRef.current) {
      lastMarkdownRef.current = value;
      activeEditorRef.current.innerHTML = markdownToHtml(value);
    }
  }, [value, activeEditorRef]);

  const handleInput = useCallback(() => {
    if (!activeEditorRef.current || isComposingRef.current) return;
    const currentHtml = activeEditorRef.current.innerHTML;
    const currentMarkdown = htmlToMarkdown(currentHtml);
    lastMarkdownRef.current = currentMarkdown;
    onChange(currentMarkdown);
  }, [activeEditorRef, onChange]);

  // Handle task checkbox clicks directly inside the contentEditable canvas
  const handleClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      const target = e.target as HTMLElement;
      if (target && target.tagName.toLowerCase() === 'input' && (target as HTMLInputElement).type === 'checkbox') {
        handleInput();
      }
    },
    [handleInput]
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.metaKey || e.ctrlKey) {
        if (e.key.toLowerCase() === 'b') {
          e.preventDefault();
          document.execCommand('bold', false);
          handleInput();
        } else if (e.key.toLowerCase() === 'i') {
          e.preventDefault();
          document.execCommand('italic', false);
          handleInput();
        } else if (e.key.toLowerCase() === 'u') {
          e.preventDefault();
          document.execCommand('underline', false);
          handleInput();
        }
      }
    },
    [handleInput]
  );

  return (
    <div
      ref={activeEditorRef}
      contentEditable={!disabled}
      suppressContentEditableWarning
      onInput={handleInput}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      onCompositionStart={() => {
        isComposingRef.current = true;
      }}
      onCompositionEnd={() => {
        isComposingRef.current = false;
        handleInput();
      }}
      data-placeholder={placeholder}
      role="textbox"
      aria-multiline="true"
      aria-label="Note content rich text editor"
      className={`rich-text-editor w-full min-h-64 md:min-h-96 p-4 bg-transparent border-0 text-sm leading-relaxed text-(--text-main) focus:outline-none overflow-y-auto ${className}`}
      style={{
        fontFamily: 'var(--font-family-active)',
        minHeight: '24rem',
      }}
    />
  );
}
