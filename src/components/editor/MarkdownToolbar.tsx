'use client';

import { useState } from 'react';
import { useEditorState, type Editor } from '@tiptap/react';
import {
  Bold, Check, Code, Heading1, Heading2, Italic, Link2, List, ListOrdered, ListTodo, Mic, MicOff, Quote, Unlink, X,
  type LucideIcon,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { useSpeechToText } from '@/hooks/useSpeechToText';

interface Tool {
  label: string;
  shortcut?: string;
  icon: LucideIcon;
  isActive: (editor: Editor) => boolean;
  run: (editor: Editor) => void;
}

const TOOLS: Tool[] = [
  { label: 'Bold', shortcut: '⌘B', icon: Bold, isActive: (e) => e.isActive('bold'), run: (e) => e.chain().focus().toggleBold().run() },
  { label: 'Italic', shortcut: '⌘I', icon: Italic, isActive: (e) => e.isActive('italic'), run: (e) => e.chain().focus().toggleItalic().run() },
  { label: 'Heading 1', icon: Heading1, isActive: (e) => e.isActive('heading', { level: 1 }), run: (e) => e.chain().focus().toggleHeading({ level: 1 }).run() },
  { label: 'Heading 2', icon: Heading2, isActive: (e) => e.isActive('heading', { level: 2 }), run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run() },
  { label: 'Bullet list', icon: List, isActive: (e) => e.isActive('bulletList'), run: (e) => e.chain().focus().toggleBulletList().run() },
  { label: 'Numbered list', icon: ListOrdered, isActive: (e) => e.isActive('orderedList'), run: (e) => e.chain().focus().toggleOrderedList().run() },
  { label: 'Task list', icon: ListTodo, isActive: (e) => e.isActive('taskList'), run: (e) => e.chain().focus().toggleTaskList().run() },
  { label: 'Quote', icon: Quote, isActive: (e) => e.isActive('blockquote'), run: (e) => e.chain().focus().toggleBlockquote().run() },
  {
    label: 'Code',
    icon: Code,
    isActive: (e) => e.isActive('code') || e.isActive('codeBlock'),
    run: (e) => {
      const { from, to } = e.state.selection;
      const spansLines = e.state.doc.textBetween(from, to, '\n').includes('\n');
      if (e.isActive('codeBlock') || spansLines) e.chain().focus().toggleCodeBlock().run();
      else e.chain().focus().toggleCode().run();
    },
  },
];

export function MarkdownToolbar({ editor }: { editor: Editor | null }) {
  const [linkUrl, setLinkUrl] = useState<string | null>(null);
  const active = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      current
        ? { tools: TOOLS.map((tool) => tool.isActive(current)), link: current.isActive('link') }
        : null,
  });
  const { isListening, interimTranscript, isSupported, toggleListening } = useSpeechToText({
    onTranscript: (text, isFinal) => {
      if (isFinal) editor?.chain().focus().insertContent({ type: 'text', text: ` ${text}` }).run();
    },
  });

  const applyLink = () => {
    if (!editor) return;
    const url = linkUrl?.trim();
    setLinkUrl(null);
    if (!url) return;
    const href = /^[a-z][a-z\d+.-]*:/i.test(url) ? url : `https://${url}`;
    if (editor.state.selection.empty && !editor.isActive('link')) {
      editor.chain().focus().insertContent({ type: 'text', text: url, marks: [{ type: 'link', attrs: { href } }] }).run();
    } else {
      editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
    }
  };

  if (linkUrl !== null) {
    return (
      <form
        className="flex items-center gap-1 border-b border-(--border-color) py-1"
        onSubmit={(event) => { event.preventDefault(); applyLink(); }}
      >
        <input
          autoFocus
          type="text"
          inputMode="url"
          aria-label="Link address"
          placeholder="https://example.com"
          value={linkUrl}
          onChange={(event) => setLinkUrl(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            setLinkUrl(null);
            editor?.commands.focus();
          }}
          className="h-11 md:h-8 min-w-0 flex-1 rounded-lg bg-(--bg-surface) px-3 text-base md:text-sm text-(--text-main) focus-ring"
        />
        <Button type="submit" variant="ghost" size="icon-sm" aria-label="Apply link" className="text-(--primary)"><Check className="h-4 w-4" /></Button>
        <Button variant="ghost" size="icon-sm" aria-label="Cancel link" onClick={() => setLinkUrl(null)}><X className="h-4 w-4" /></Button>
      </form>
    );
  }

  const tone = (isActive: boolean) => (isActive ? 'bg-(--primary)/15 text-(--primary)' : undefined);
  // Keeps the text selection when a tool is clicked.
  const keepSelection = (event: React.MouseEvent) => event.preventDefault();

  return (
    <div role="toolbar" aria-label="Formatting tools" className="flex select-none items-center gap-0.5 overflow-x-auto border-b border-(--border-color) py-1 max-md:pr-10 max-md:[mask-image:linear-gradient(to_right,black_calc(100%-3rem),transparent)]">
      {TOOLS.map(({ label, shortcut, icon: Icon, run }, index) => (
        <Button
          key={label}
          variant="ghost"
          size="icon-sm"
          disabled={!editor}
          aria-label={label}
          aria-pressed={active?.tools[index] ?? false}
          title={shortcut ? `${label} (${shortcut})` : label}
          onMouseDown={keepSelection}
          onClick={() => editor && run(editor)}
          className={`${tone(active?.tools[index] ?? false)}`}
        >
          <Icon className="h-4 w-4" />
        </Button>
      ))}
      <Button
        variant="ghost"
          size="icon-sm"
        disabled={!editor}
        aria-label={active?.link ? 'Remove link' : 'Add link'}
        title={active?.link ? 'Remove link' : 'Add link'}
        onMouseDown={keepSelection}
        onClick={() => (active?.link ? editor?.chain().focus().extendMarkRange('link').unsetLink().run() : setLinkUrl(''))}
        className={`${tone(active?.link ?? false)}`}
      >
        {active?.link ? <Unlink className="h-4 w-4" /> : <Link2 className="h-4 w-4" />}
      </Button>
      {isSupported && (
        <Button
          variant="ghost"
          size="icon-sm"
          disabled={!editor}
          aria-label={isListening ? 'Stop dictation' : 'Dictate'}
          title={isListening ? 'Stop dictation' : 'Dictate'}
          onMouseDown={keepSelection}
          onClick={toggleListening}
          className={`${isListening ? 'text-(--danger-text) bg-(--danger)/15' : tone(false)}`}
        >
          {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </Button>
      )}
      {isListening && (
        <span className="hidden max-w-64 truncate pl-2 text-xs italic text-(--text-muted) md:inline">
          {interimTranscript || 'Speak now…'}
        </span>
      )}
    </div>
  );
}
