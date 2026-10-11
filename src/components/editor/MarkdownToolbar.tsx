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
} from 'lucide-react';
import { applyMarkdownAction, type MarkdownAction } from '@/lib/markdown-tools';

interface MarkdownToolbarProps {
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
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
  onContentChange,
  disabled = false,
}: MarkdownToolbarProps) {
  const handleAction = (action: MarkdownAction) => {
    if (disabled || !textareaRef.current) return;
    const newContent = applyMarkdownAction(textareaRef.current, action);
    onContentChange(newContent);
  };

  return (
    <div
      role="toolbar"
      aria-label="Formatting tools"
      className="flex items-center space-x-0.5 px-6 py-2 border-b border-(--border-color)/60 bg-(--bg-surface)/40 backdrop-blur-sm overflow-x-auto select-none"
    >
      {TOOLS.map((tool) => (
        <button
          key={tool.action}
          type="button"
          disabled={disabled}
          onClick={() => handleAction(tool.action)}
          className="p-1.5 rounded-lg text-(--text-muted) hover:text-(--text-main) hover:bg-(--bg-surface-hover) transition-colors focus:outline-none focus:ring-1 focus:ring-(--primary) disabled:opacity-40 disabled:cursor-not-allowed"
          title={tool.shortcut ? `${tool.label} (${tool.shortcut})` : tool.label}
          aria-label={tool.label}
        >
          {tool.icon}
        </button>
      ))}
    </div>
  );
}
