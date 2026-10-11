'use client';

import React, { useEffect, useRef, useState } from 'react';
import { X, Moon, Sun, Coffee, Palette, Type, Check, Share2 } from 'lucide-react';
import { useDialogFocus } from '@/hooks/useDialogFocus';

interface SocialAccount {
  id: string;
  provider: string;
  accountType: string;
  displayName: string;
  expiresAt: string | null;
  needsReauthorization: boolean;
}

const SOCIAL_PROVIDERS = [
  { id: 'facebook', label: 'Facebook Pages', key: 'FACEBOOK' },
  { id: 'x', label: 'X (Twitter)', key: 'X' },
  { id: 'linkedin', label: 'LinkedIn', key: 'LINKEDIN' },
  { id: 'threads', label: 'Threads', key: 'THREADS' },
] as const;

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
  const [socialAccounts, setSocialAccounts] = useState<SocialAccount[]>([]);
  const [configuredProviders, setConfiguredProviders] = useState<Record<string, boolean>>({});
  const [socialLoading, setSocialLoading] = useState(false);
  const [socialError, setSocialError] = useState<string | null>(null);
  const [socialNotice, setSocialNotice] = useState<string | null>(null);
  const [themeError, setThemeError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(isOpen, dialogRef, onClose);

  useEffect(() => {
    if (!isOpen || !isAuthenticated) {
      if (!isAuthenticated) setSocialAccounts([]);
      return;
    }

    let cancelled = false;
    setSocialLoading(true);
    setSocialError(null);
    fetch('/api/social/accounts')
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not load social accounts.');
        if (!cancelled) {
          setSocialAccounts(data.accounts);
          setConfiguredProviders(data.configuredProviders);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setSocialError(error instanceof Error ? error.message : 'Could not load social accounts.');
        }
      })
      .finally(() => {
        if (!cancelled) setSocialLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, isAuthenticated]);

  useEffect(() => {
    if (!oauthResult) {
      setSocialNotice(null);
      return;
    }
    const [provider, result] = oauthResult.includes(':')
      ? oauthResult.split(':', 2)
      : ['linkedin', oauthResult];
    const label = SOCIAL_PROVIDERS.find((candidate) => candidate.id === provider)?.label ?? provider;
    const messages: Record<string, string> = {
      connected: `${label} account connected.`,
      access_denied: `${label} authorization was cancelled.`,
      invalid_state: `${label} authorization could not be verified. Please try again.`,
      auth_required: 'Sign in again, then connect the social account.',
      account_in_use: `That ${label} account is already connected to another Inkwell account.`,
      no_eligible_accounts: `No eligible ${label} destinations were found for this account.`,
      connection_failed: `${label} could not complete the connection. Check app access and try again.`,
    };
    setSocialNotice(messages[result] ?? null);
  }, [oauthResult]);

  const disconnectSocialAccount = async (accountId: string) => {
    setSocialLoading(true);
    setSocialError(null);
    try {
      const response = await fetch(`/api/social/accounts/${accountId}`, { method: 'DELETE' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not disconnect social account.');
      setSocialAccounts((current) => current.filter((account) => account.id !== accountId));
      setSocialNotice('Social account disconnected.');
    } catch (error) {
      setSocialError(error instanceof Error ? error.message : 'Could not disconnect social account.');
    } finally {
      setSocialLoading(false);
    }
  };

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
    <div
      className="motion-fade-in fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      tabIndex={-1}
    >
      <div className="motion-dialog-enter w-full max-w-lg bg-(--bg-surface) border border-(--border-color) rounded-xl shadow-2xl overflow-hidden p-6 space-y-6 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-(--border-color) pb-4">
          <div className="flex items-center space-x-2">
            <Palette className="w-5 h-5 text-(--primary)" />
            <h2 id="settings-modal-title" className="text-xl font-bold text-(--text-main)">
              Appearance & Settings
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-(--text-muted) hover:text-(--text-main) hover:bg-(--bg-surface-hover) btn-interactive focus-ring"
            aria-label="Close settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Color Theme Selector */}
        <div className="space-y-3">
          <label className="text-sm font-semibold text-(--text-main) flex items-center space-x-2">
            <Palette className="w-4 h-4 text-(--primary)" />
            <span>Color Theme</span>
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {COLOR_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const isSelected = colorTheme === opt.id;
              return (
                <button
                  key={opt.id}
                  onClick={() => { void updateColorTheme(opt.id); }}
                  className={`flex flex-col text-left p-3.5 rounded-xl border btn-interactive focus-ring ${
                    isSelected
                      ? 'border-(--primary) bg-(--primary)/10 ring-1 ring-(--primary)'
                      : 'border-(--border-color) bg-(--bg-card) hover:bg-(--bg-surface-hover)'
                  }`}
                >
                  <div className="flex items-center justify-between w-full mb-1">
                    <div className="flex items-center space-x-2">
                      <Icon className="w-4 h-4 text-(--primary)" />
                      <span className="font-semibold text-sm text-(--text-main)">
                        {opt.label}
                      </span>
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-(--primary)" />}
                  </div>
                  <span className="text-xs text-(--text-muted)">{opt.desc}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Font Theme Selector */}
        <div className="space-y-3 pt-2 border-t border-(--border-color)">
          <label className="text-sm font-semibold text-(--text-main) flex items-center space-x-2">
            <Type className="w-4 h-4 text-(--primary)" />
            <span>Font Theme</span>
          </label>
          <div className="space-y-2">
            {FONT_OPTIONS.map((opt) => {
              const isSelected = fontTheme === opt.id;
              return (
                <button
                  key={opt.id}
                  onClick={() => { void updateFontTheme(opt.id); }}
                  className={`w-full flex items-center justify-between p-3.5 rounded-xl border text-left btn-interactive focus-ring ${
                    isSelected
                      ? 'border-(--primary) bg-(--primary)/10 ring-1 ring-(--primary)'
                      : 'border-(--border-color) bg-(--bg-card) hover:bg-(--bg-surface-hover)'
                  }`}
                >
                  <div>
                    <span className="block font-semibold text-sm text-(--text-main)">
                      {opt.label}
                    </span>
                    <span className="text-xs text-(--text-muted)">{opt.sample}</span>
                  </div>
                  {isSelected && <Check className="w-4 h-4 text-(--primary)" />}
                </button>
              );
            })}
          </div>
        </div>

        {themeError && <p className="text-xs text-red-400" role="alert">{themeError}</p>}

        <section className="space-y-3 pt-2 border-t border-(--border-color)" aria-labelledby="social-settings-title">
          <div className="flex items-center space-x-2">
            <Share2 className="w-4 h-4 text-(--primary)" />
            <h3 id="social-settings-title" className="text-sm font-semibold text-(--text-main)">
              Social accounts
            </h3>
          </div>
          {!isAuthenticated ? (
            <p className="text-xs text-(--text-muted)">Sign in to connect social accounts.</p>
          ) : socialLoading ? (
            <p className="text-xs text-(--text-muted)" role="status">Loading connected destinations…</p>
          ) : (
            <div className="space-y-2">
              <p className="text-xs text-(--text-muted)">
                Connect accounts to make their eligible destinations available in the note publisher.
              </p>
              {SOCIAL_PROVIDERS.map((provider) => {
                const accounts = socialAccounts.filter((account) => account.provider === provider.key);
                return (
                  <div key={provider.id} className="rounded-lg border border-(--border-color) p-3 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-(--text-main)">{provider.label}</span>
                      {configuredProviders[provider.id] ? (
                        <a
                          href={`/api/social/${provider.id}/connect`}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-(--primary) text-(--primary-contrast) hover:opacity-90 btn-interactive focus-ring"
                        >
                          {accounts.length ? 'Connect another' : 'Connect'}
                        </a>
                      ) : (
                        <span className="text-xs text-(--text-muted)">Setup required</span>
                      )}
                    </div>
                    {accounts.map((account) => (
                      <div key={account.id} className="flex items-center justify-between gap-3 text-xs">
                        <span className="text-(--text-muted)">
                          {account.displayName} · {account.accountType.toLowerCase()}
                          {account.needsReauthorization ? ' · reconnect required' : ''}
                        </span>
                        <button
                          type="button"
                          disabled={socialLoading}
                          onClick={() => void disconnectSocialAccount(account.id)}
                          className="text-red-400 hover:text-red-300 disabled:opacity-50"
                        >
                          Disconnect
                        </button>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
          {socialNotice && <p className="text-xs text-(--text-muted)" role="status">{socialNotice}</p>}
          {socialError && <p className="text-xs text-red-400" role="alert">{socialError}</p>}
        </section>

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
          <button
            onClick={onClose}
            className="px-5 py-2.5 rounded-lg text-sm font-semibold bg-(--primary) text-(--primary-contrast) hover:opacity-90 btn-interactive focus-ring"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
