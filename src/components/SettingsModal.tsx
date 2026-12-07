'use client';

import { useState, type ReactNode } from 'react';
import { Moon, Sun, Coffee, Palette, Type, Check } from 'lucide-react';
import { Button, Dialog } from '@/components/ui';
import { SocialAccountsSection } from '@/components/settings/SocialAccountsSection';

interface OptionCardProps {
  title: string;
  description: string;
  icon?: ReactNode;
  isSelected: boolean;
  onSelect: () => void;
}

function OptionCard({ title, description, icon, isSelected, onSelect }: OptionCardProps) {
  return (
    <button
      type="button"
      aria-pressed={isSelected}
      onClick={onSelect}
      className={`flex w-full items-center justify-between gap-2 rounded-xl border p-3.5 text-left btn-interactive focus-ring ${
        isSelected
          ? 'border-(--primary) bg-(--primary)/10 ring-1 ring-(--primary)'
          : 'border-(--border-color) bg-(--bg-card) hover:bg-(--bg-surface-hover)'
      }`}
    >
      <span>
        <span className="flex items-center gap-2 text-sm font-semibold text-(--text-main)">{icon}{title}</span>
        <span className="text-xs text-(--text-muted)">{description}</span>
      </span>
      {isSelected && <Check className="h-4 w-4 shrink-0 text-(--primary)" aria-hidden="true" />}
    </button>
  );
}

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  colorTheme: string;
  fontTheme: string;
  onSelectColorTheme: (theme: string) => void | Promise<void>;
  onSelectFontTheme: (font: string) => void | Promise<void>;
  isAuthenticated: boolean;
  oauthResult: string | null;
}

export function SettingsModal({
  isOpen,
  onClose,
  colorTheme,
  fontTheme,
  onSelectColorTheme,
  onSelectFontTheme,
  isAuthenticated,
  oauthResult,
}: SettingsModalProps) {
  const [themeError, setThemeError] = useState<string | null>(null);

  const updateColorTheme = async (theme: string) => {
    setThemeError(null);
    try {
      await onSelectColorTheme(theme);
    } catch (error) {
      setThemeError(error instanceof Error ? error.message : 'Could not save the color theme.');
    }
  };

  const updateFontTheme = async (font: string) => {
    setThemeError(null);
    try {
      await onSelectFontTheme(font);
    } catch (error) {
      setThemeError(error instanceof Error ? error.message : 'Could not save the font preference.');
    }
  };

  if (!isOpen) return null;

  const COLOR_OPTIONS = [
    { id: 'dark', label: 'Dark Mode', icon: Moon, desc: 'Deep slate navy with cyan accents' },
    { id: 'light', label: 'Light Mode', icon: Sun, desc: 'Clean white canvas with sky blue' },
    { id: 'sepia', label: 'Sepia / Warm', icon: Coffee, desc: 'Cozy warm paper tone with amber' },
    { id: 'slate', label: 'Slate Royal', icon: Palette, desc: 'Cool midnight slate with blue' },
  ];

  const FONT_OPTIONS = [
    { id: 'sans', label: 'Sans-serif (Inter)', sample: 'Clean, modern, geometric' },
    { id: 'serif', label: 'Serif (Lora)', sample: 'Classic, editorial, elegant' },
    { id: 'mono', label: 'Monospace (Fira Code)', sample: 'Technical, code-friendly' },
  ];

  return (
    <Dialog title="Appearance & settings" icon={Palette} size="lg" onClose={onClose}>
        {/* Color Theme Selector */}
        <div className="space-y-3">
          <h3 className="text-sm font-semibold text-(--text-main) flex items-center space-x-2">
            <Palette className="w-4 h-4 text-(--primary)" />
            <span>Color Theme</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {COLOR_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const isSelected = colorTheme === opt.id;
              return (
                <OptionCard key={opt.id} isSelected={isSelected} onSelect={() => { void updateColorTheme(opt.id); }} title={opt.label} description={opt.desc} icon={<Icon className="h-4 w-4 text-(--primary)" aria-hidden="true" />} />
              );
            })}
          </div>
        </div>

        {/* Font Theme Selector */}
        <div className="space-y-3 pt-2 border-t border-(--border-color)">
          <h3 className="text-sm font-semibold text-(--text-main) flex items-center space-x-2">
            <Type className="w-4 h-4 text-(--primary)" />
            <span>Font Theme</span>
          </h3>
          <div className="space-y-2">
            {FONT_OPTIONS.map((opt) => {
              const isSelected = fontTheme === opt.id;
              return (
                <OptionCard key={opt.id} isSelected={isSelected} onSelect={() => { void updateFontTheme(opt.id); }} title={opt.label} description={opt.sample} />
              );
            })}
          </div>
        </div>

        {themeError && <p className="text-xs text-(--danger-text)" role="alert">{themeError}</p>}

        <SocialAccountsSection isOpen={isOpen} isAuthenticated={isAuthenticated} oauthResult={oauthResult} />

        {/* Keyboard navigation quick tips */}
        <div className="p-3 bg-(--bg-surface-hover) rounded-lg text-xs text-(--text-muted) space-y-1">
          <span className="font-semibold block text-(--text-main)">Keyboard Shortcuts:</span>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
            <div><kbd className="px-1.5 py-0.5 bg-(--bg-main) rounded border border-(--border-color) font-mono">Cmd+N</kbd> New Note</div>
            <div><kbd className="px-1.5 py-0.5 bg-(--bg-main) rounded border border-(--border-color) font-mono">Cmd+S</kbd> Save Note</div>
            <div><kbd className="px-1.5 py-0.5 bg-(--bg-main) rounded border border-(--border-color) font-mono">Cmd+Shift+F</kbd> Zen Mode</div>
            <div><kbd className="px-1.5 py-0.5 bg-(--bg-main) rounded border border-(--border-color) font-mono">/</kbd> Focus Search</div>
            <div><kbd className="px-1.5 py-0.5 bg-(--bg-main) rounded border border-(--border-color) font-mono">↑ / ↓</kbd> Move Selection</div>
            <div><kbd className="px-1.5 py-0.5 bg-(--bg-main) rounded border border-(--border-color) font-mono">Esc</kbd> Close / Exit</div>
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <Button onClick={onClose}>Done</Button>
        </div>
    </Dialog>
  );
}
