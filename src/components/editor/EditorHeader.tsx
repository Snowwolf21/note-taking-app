'use client';

import React, { useState, useEffect } from 'react';
import { ArrowLeft, Eye, Edit3, Share2, Maximize2, Minimize2 } from 'lucide-react';

import {
  SocialPublishPopover,
  type SocialDestination,
} from './SocialPublishPopover';
import { Button } from '@/components/ui/Button';
import { ExportMenu } from './ExportMenu';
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

        <ExportMenu title={title} content={content} open={exportOpen} onOpenChange={setExportOpen} />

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
