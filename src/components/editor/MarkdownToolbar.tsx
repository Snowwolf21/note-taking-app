'use client';

import React from 'react';
import {
  Bold,
  Italic,
  Heading1,
  Heading2,
  List,
  ListTodo,
  Quote,
  Code,
  Link2,
  Mic,
  MicOff,
} from 'lucide-react';
import {
  applyMarkdownAction,
  insertTextAtCursor,
  type MarkdownAction,
} from '@/lib/markdown-tools';
import { htmlToMarkdown } from '@/lib/html-markdown';
import { useSpeechToText } from '@/hooks/useSpeechToText';

interface MarkdownToolbarProps {
  textareaRef?: React.RefObject<HTMLTextAreaElement | null>;
  editorRef?: React.RefObject<HTMLDivElement | null>;
  onContentChange: (newContent: string) => void;
  disabled?: boolean;
}

interface ToolItem {
  action: MarkdownAction;
  icon: React.ReactNode;
  label: string;
  shortcut?: string;
}

const TOOLS: ToolItem[] = [
  { action: 'bold', icon: <Bold className="w-3.5 h-3.5" />, label: 'Bold', shortcut: '⌘B' },
  { action: 'italic', icon: <Italic className="w-3.5 h-3.5" />, label: 'Italic', shortcut: '⌘I' },
  { action: 'h1', icon: <Heading1 className="w-3.5 h-3.5" />, label: 'Heading 1' },
  { action: 'h2', icon: <Heading2 className="w-3.5 h-3.5" />, label: 'Heading 2' },
  { action: 'bullet', icon: <List className="w-3.5 h-3.5" />, label: 'Bullet List' },
  { action: 'check', icon: <ListTodo className="w-3.5 h-3.5" />, label: 'Task List' },
  { action: 'quote', icon: <Quote className="w-3.5 h-3.5" />, label: 'Quote' },
  { action: 'code', icon: <Code className="w-3.5 h-3.5" />, label: 'Code' },
  { action: 'link', icon: <Link2 className="w-3.5 h-3.5" />, label: 'Link', shortcut: '⌘K' },
];

export function MarkdownToolbar({
  textareaRef,
  editorRef,
  onContentChange,
  disabled = false,
}: MarkdownToolbarProps) {
  const {
    isListening,
    interimTranscript,
    isSupported,
    toggleListening,
  } = useSpeechToText({
    onTranscript: (text, isFinal) => {
      if (!isFinal) return;
      if (editorRef?.current) {
        editorRef.current.focus();
        document.execCommand('insertText', false, ` ${text}`);
        onContentChange(htmlToMarkdown(editorRef.current.innerHTML));
      } else if (textareaRef?.current) {
        const updated = insertTextAtCursor(textareaRef.current, text);
        onContentChange(updated);
      }
    },
  });

  const handleAction = (action: MarkdownAction) => {
    if (disabled) return;

    // Rich Text (Word-Style) Formatting Mode
    if (editorRef?.current) {
      editorRef.current.focus();

      switch (action) {
        case 'bold':
          document.execCommand('bold', false);
          break;
        case 'italic':
          document.execCommand('italic', false);
          break;
        case 'h1':
          document.execCommand('formatBlock', false, '<h1>');
          break;
        case 'h2':
          document.execCommand('formatBlock', false, '<h2>');
          break;
        case 'bullet':
          document.execCommand('insertUnorderedList', false);
          break;
        case 'check': {
          const selection = window.getSelection();
          const selectedText = selection ? selection.toString() : '';
          const taskHtml = `<ul class="task-list"><li data-task="true"><input type="checkbox" /> <span>${selectedText || 'Task item'}</span></li></ul>`;
          document.execCommand('insertHTML', false, taskHtml);
          break;
        }
        case 'quote':
          document.execCommand('formatBlock', false, '<blockquote>');
          break;
        case 'code': {
          const selection = window.getSelection();
          const selectedText = selection ? selection.toString() : '';
          if (selectedText.includes('\n')) {
            document.execCommand('insertHTML', false, `<pre><code>${selectedText || '// code'}</code></pre>`);
          } else {
            document.execCommand('insertHTML', false, `<code>${selectedText || 'code'}</code>`);
          }
          break;
        }
        case 'link': {
          const url = prompt('Enter destination URL:', 'https://');
          if (url) {
            document.execCommand('createLink', false, url);
          }
          break;
        }
      }

      onContentChange(htmlToMarkdown(editorRef.current.innerHTML));
      return;
    }

    // Plain Textarea Fallback Mode
    if (textareaRef?.current) {
      const newContent = applyMarkdownAction(textareaRef.current, action);
      onContentChange(newContent);
    }
  };

  return (
    <div
      role="toolbar"
      aria-label="Formatting tools"
      className="flex items-center justify-between px-6 py-2 border-b border-(--border-color)/60 bg-(--bg-surface)/40 backdrop-blur-sm overflow-x-auto select-none"
    >
      <div className="flex items-center space-x-0.5">
        {TOOLS.map((tool) => (
          <button
            key={tool.action}
            type="button"
            disabled={disabled}
            onMouseDown={(e: React.MouseEvent<HTMLButtonElement>) => {
              // Prevent losing selection on click
              e.preventDefault();
            }}
            onClick={() => handleAction(tool.action)}
            className="p-1.5 rounded-lg text-(--text-muted) hover:text-(--text-main) hover:bg-(--bg-surface-hover) transition-colors focus:outline-none focus:ring-1 focus:ring-(--primary) disabled:opacity-40 disabled:cursor-not-allowed"
            title={tool.shortcut ? `${tool.label} (${tool.shortcut})` : tool.label}
            aria-label={tool.label}
          >
            {tool.icon}
          </button>
        ))}

        {/* Separator */}
        <div className="h-4 w-px bg-(--border-color) mx-1.5" />

        {/* Audio to Text / Dictation */}
        <button
          type="button"
          disabled={disabled || !isSupported}
          onMouseDown={(e: React.MouseEvent<HTMLButtonElement>) => {
            e.preventDefault();
          }}
          onClick={toggleListening}
          className={`flex items-center space-x-1.5 px-2 py-1 rounded-lg text-xs font-medium transition-all focus:outline-none focus:ring-1 focus:ring-(--primary) ${
            isListening
              ? 'bg-red-500/15 text-red-500 ring-1 ring-red-500/40 animate-pulse'
              : 'text-(--text-muted) hover:text-(--text-main) hover:bg-(--bg-surface-hover)'
          } disabled:opacity-40 disabled:cursor-not-allowed`}
          title={
            !isSupported
              ? 'Audio to text not supported in this browser'
              : isListening
              ? 'Stop dictation'
              : 'Dictate note (Audio to Text)'
          }
          aria-label={isListening ? 'Stop dictation' : 'Dictate note (Audio to Text)'}
        >
          {isListening ? (
            <>
              <MicOff className="w-4 h-4 text-red-500" />
              <span className="text-[11px] font-semibold text-red-500">Listening…</span>
            </>
          ) : (
            <>
              <Mic className="w-4 h-4" />
              <span className="text-[11px] hidden sm:inline">Dictate</span>
            </>
          )}
        </button>
      </div>

      {/* Live Interim Speech Transcription Indicator */}
      {isListening && (
        <div className="hidden md:flex items-center space-x-1.5 text-[11px] text-(--text-muted) pl-3 animate-fade-in truncate max-w-64">
          <span className="w-2 h-2 rounded-full bg-red-500 animate-ping inline-block shrink-0" />
          <span className="truncate italic">
            {interimTranscript ? `"${interimTranscript}"` : 'Speak now…'}
          </span>
        </div>
      )}
    </div>
  );
}
