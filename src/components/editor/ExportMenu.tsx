'use client';

import { useEffect, useRef } from 'react';
import { Download, FileText, Copy, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { downloadNoteFile } from '@/lib/markdown-tools';
import { toast } from '@/store/useToastStore';

interface ExportMenuProps {
  title: string;
  content: string;
  /** Owned by the header, which must know whether a menu is open before Escape leaves Zen Mode. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** The editor's Export button: download as Markdown or text, or copy the note. */
export function ExportMenu({ title, content, open, onOpenChange }: ExportMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) onOpenChange(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [open, onOpenChange]);

  const download = (format: 'markdown' | 'text', label: string) => {
    onOpenChange(false);
    downloadNoteFile(title, content, format);
    toast.success(`Downloaded as ${label}`);
  };
  const copy = async () => {
    onOpenChange(false);
    try {
      await navigator.clipboard.writeText(content);
      toast.success('Note content copied to clipboard');
    } catch {
      toast.error('Could not copy to clipboard');
    }
  };
  const items = [
    { label: 'Markdown (.md)', icon: <FileText className="w-3.5 h-3.5 text-cyan-400 shrink-0" />, run: () => download('markdown', 'Markdown (.md)') },
    { label: 'Plain Text (.txt)', icon: <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />, run: () => download('text', 'Plain Text (.txt)') },
    { label: 'Copy to Clipboard', icon: <Copy className="w-3.5 h-3.5 text-(--success-text) shrink-0" />, run: () => void copy() },
  ];

  return (
    <div className="relative" ref={menuRef}>
      <Button variant="ghost" size="sm"
        onClick={() => onOpenChange(!open)}
        disabled={!content.trim()}
        className="min-w-11 md:min-w-8"
        aria-label="Export note"
        aria-expanded={open}
        aria-haspopup="menu"
        title="Export or download note"
      >
        <Download className="w-4 h-4" />
        <span className="hidden sm:inline">Export</span>
        <ChevronDown className="hidden sm:block w-3 h-3" />
      </Button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-1.5 w-48 bg-(--bg-card) border border-(--border-color) rounded-xl shadow-xl z-50 p-1.5 space-y-0.5 animate-in fade-in zoom-in-95 text-xs"
        >
          {items.map((item) => (
            <Button key={item.label} variant="ghost" size="sm" fullWidth role="menuitem" onClick={item.run} className="justify-start text-(--text-main)">
              {item.icon}
              <span>{item.label}</span>
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}
