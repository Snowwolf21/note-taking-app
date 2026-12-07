'use client';

import { useEffect, useState } from 'react';
import { Share2 } from 'lucide-react';
import { Button, buttonClassName } from '@/components/ui';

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

/** Settings → Social accounts: connect and disconnect the accounts notes can be published to. */
export function SocialAccountsSection({ isOpen, isAuthenticated, oauthResult }: { isOpen: boolean; isAuthenticated: boolean; oauthResult: string | null }) {
  const [socialAccounts, setSocialAccounts] = useState<SocialAccount[]>([]);
  const [configuredProviders, setConfiguredProviders] = useState<Record<string, boolean>>({});
  const [socialLoading, setSocialLoading] = useState(false);
  const [socialError, setSocialError] = useState<string | null>(null);
  const [socialNotice, setSocialNotice] = useState<string | null>(null);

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
      unavailable: `${label} could not be connected because Inkwell could not check your session. Please try again in a moment.`,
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

  return (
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
                      className={buttonClassName({ size: 'sm' })}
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
                    <Button variant="link" size="sm" disabled={socialLoading}
                      onClick={() => void disconnectSocialAccount(account.id)}
                      className="text-(--danger-text)">
                      Disconnect
                    </Button>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      )}
      {socialNotice && <p className="text-xs text-(--text-muted)" role="status">{socialNotice}</p>}
      {socialError && <p className="text-xs text-(--danger-text)" role="alert">{socialError}</p>}
    </section>
  );
}
