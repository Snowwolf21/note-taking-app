'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  ArrowLeft,
  Eye,
  Edit3,
  Share2,
  Download,
  FileText,
  Copy,
  ChevronDown,
  Maximize2,
  Minimize2,
} from 'lucide-react';

import {
  SocialPublishPopover,
  type SocialDestination,
} from './SocialPublishPopover';
import { Button } from '@/components/ui/Button';
import { downloadNoteFile } from '@/lib/markdown-tools';
import { toast } from '@/store/useToastStore';
import { useAppStore } from '@/store/useAppStore';

interface EditorHeaderProps {
  mode: 'edit' | 'preview';
  onSetMode: (mode: 'edit' | 'preview') => void;
  onBack: () => void;
  canPublish: boolean;
  onRequestPublish: () => void;
  title: string;
  content: string;
  // Social publishing props
  socialDestinations: SocialDestination[];
  selectedDestinationIds: string[];
  socialPickerOpen: boolean;
  socialPickerPosition: { left: number; top: number } | null;
  publishingToSocial: boolean;
  socialTriggerRef: React.RefObject<HTMLButtonElement | null>;
  socialPickerRef: React.RefObject<HTMLDivElement | null>;
  onToggleDestination: (id: string) => void;
  onToggleAllDestinations: () => void;
  allEligibleSelected: boolean;
  onPublishToSocial: () => void;
}

export function EditorHeader({
  mode,
  onSetMode,
  onBack,
  canPublish,
  onRequestPublish,
  title,
  content,
  socialDestinations,
  selectedDestinationIds,
  socialPickerOpen,
  socialPickerPosition,
  publishingToSocial,
  socialTriggerRef,
  socialPickerRef,
  onToggleDestination,
  onToggleAllDestinations,
  allEligibleSelected,
  onPublishToSocial,
}: EditorHeaderProps) {
  const [exportOpen, setExportOpen] = useState(false);
  const exportRef = useRef<HTMLDivElement>(null);

  const isZenMode = useAppStore((state) => state.isZenMode);
  const toggleZenMode = useAppStore((state) => state.toggleZenMode);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        toggleZenMode();
      } else if (e.key === 'Escape' && isZenMode) {
        if (!exportOpen && !socialPickerOpen) {
          e.preventDefault();
          toggleZenMode();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleZenMode, isZenMode, exportOpen, socialPickerOpen]);

  useEffect(() => {
    if (!exportOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [exportOpen]);

  const handleCopyText = async () => {
    setExportOpen(false);
    try {
      await navigator.clipboard.writeText(content);
      toast.success('Note content copied to clipboard');
    } catch {
      toast.error('Could not copy to clipboard');
    }
  };

  return (
    <div className="px-2 py-1.5 md:px-3 md:py-2.5 border-b border-(--border-color) flex items-center justify-between gap-2 shrink-0">
      <div className="flex items-center gap-1">
        <Button variant="ghost" size="icon-sm" onClick={onBack} aria-label="Back to note list" className="md:hidden">
          <ArrowLeft className="w-5 h-5" />
        </Button>
        <div className="flex items-center rounded-xl border border-(--border-color)">
          {([['edit', 'Edit', Edit3], ['preview', 'Preview', Eye]] as const).map(([value, label, Icon]) => (
            <Button variant="ghost" size="sm"
              key={value}
              onClick={() => onSetMode(value)}
              aria-label={`${label} note`}
              aria-pressed={mode === value}
              className={mode === value ? 'min-w-11 md:min-w-8 bg-(--primary)/15 text-(--primary)' : 'min-w-11 md:min-w-8'}
            >
              <Icon className="w-4 h-4" />
              <span className="hidden sm:inline">{label}</span>
            </Button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-1">
        {/* A phone already shows nothing but the note. */}
        <Button variant="ghost" size="sm"
          onClick={toggleZenMode}
          aria-label={isZenMode ? 'Exit Zen Mode' : 'Enter Zen Mode'}
          aria-pressed={isZenMode}
          title="Zen Mode (Cmd+Shift+F)"
          className={isZenMode ? 'hidden md:inline-flex text-(--primary)' : 'hidden md:inline-flex'}
        >
          {isZenMode ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </Button>

        {/* Note Export Dropdown */}
        <div className="relative" ref={exportRef}>
          <Button variant="ghost" size="sm"
            onClick={() => setExportOpen((open) => !open)}
            disabled={!content.trim()}
            className="min-w-11 md:min-w-8"
            aria-label="Export note"
            aria-expanded={exportOpen}
            aria-haspopup="menu"
            title="Export or download note"
          >
            <Download className="w-4 h-4" />
            <span className="hidden sm:inline">Export</span>
            <ChevronDown className="hidden sm:block w-3 h-3" />
          </Button>

          {exportOpen && (
            <div
              role="menu"
              className="absolute right-0 top-full mt-1.5 w-48 bg-(--bg-card) border border-(--border-color) rounded-xl shadow-xl z-50 p-1.5 space-y-0.5 animate-in fade-in zoom-in-95 text-xs"
            >
              <Button variant="ghost" size="sm" fullWidth
                role="menuitem"
                onClick={() => {
                  setExportOpen(false);
                  downloadNoteFile(title, content, 'markdown');
                  toast.success('Downloaded as Markdown (.md)');
                }}
                className="justify-start text-(--text-main)"
              >
                <FileText className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                <span>Markdown (.md)</span>
              </Button>
              <Button variant="ghost" size="sm" fullWidth
                role="menuitem"
                onClick={() => {
                  setExportOpen(false);
                  downloadNoteFile(title, content, 'text');
                  toast.success('Downloaded as Plain Text (.txt)');
                }}
                className="justify-start text-(--text-main)"
              >
                <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                <span>Plain Text (.txt)</span>
              </Button>
              <Button variant="ghost" size="sm" fullWidth
                role="menuitem"
                onClick={handleCopyText}
                className="justify-start text-(--text-main)"
              >
                <Copy className="w-3.5 h-3.5 text-(--success-text) shrink-0" />
                <span>Copy to Clipboard</span>
              </Button>
            </div>
          )}
        </div>

        {/* Social Publishing Popover Trigger */}
        <div className="relative">
          <Button variant="primary" size="sm"
            ref={socialTriggerRef}
            onClick={onRequestPublish}
            disabled={!canPublish || publishingToSocial}
            className="min-w-11 md:min-w-8"
            aria-label="Publish to social networks"
            aria-expanded={socialPickerOpen}
            aria-haspopup="dialog"
            aria-controls="social-destination-picker"
          >
            <Share2 className="w-4 h-4" />
            <span className="hidden sm:inline">{publishingToSocial ? 'Publishing…' : 'Publish'}</span>
          </Button>

          <SocialPublishPopover
            isOpen={socialPickerOpen}
            position={socialPickerPosition}
            popoverRef={socialPickerRef}
            socialDestinations={socialDestinations}
            selectedDestinationIds={selectedDestinationIds}
            onToggleDestination={onToggleDestination}
            onToggleAllDestinations={onToggleAllDestinations}
            allEligibleSelected={allEligibleSelected}
            title={title}
            content={content}
            publishingToSocial={publishingToSocial}
            onPublish={onPublishToSocial}
          />
        </div>

      </div>
    </div>
  );
}
