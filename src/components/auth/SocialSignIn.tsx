'use client';

import { useEffect, useState } from 'react';
import { GoogleLogo } from '@/components/GoogleLogo';

type OAuthProvider = 'google' | 'linkedin';

/** "Continue with Google / LinkedIn": only the providers the server has settings for. */
export function SocialSignIn() {
  const [providers, setProviders] = useState<OAuthProvider[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    fetch('/api/auth/oauth/providers')
      .then(async (response) => {
        if (!response.ok) throw new Error(`Provider discovery failed with status ${response.status}.`);
        const data = await response.json() as { providers?: unknown };
        if (!Array.isArray(data.providers)) throw new Error('Provider discovery returned an invalid response.');
        const available = data.providers.filter(
          (provider): provider is OAuthProvider => provider === 'google' || provider === 'linkedin',
        );
        if (isCurrent) setProviders(available);
      })
      .catch((error: unknown) => {
        console.error('Could not load social sign-in providers:', error);
        if (isCurrent) {
          setProviders([]);
          setFailed(true);
        }
      })
      .finally(() => {
        if (isCurrent) setLoading(false);
      });
    return () => { isCurrent = false; };
  }, []);

  return (
    <>
      {providers.length > 0 && (
        <div className="space-y-3">
          <p className="text-center text-xs text-(--text-muted)">or continue with</p>
          <div className="grid grid-cols-2 gap-3">
            {providers.map((provider) => (
              <a
                key={provider}
                href={`/api/auth/oauth/${provider}`}
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-(--border-color) bg-(--bg-card) px-3 py-2 text-sm font-semibold text-(--text-main) transition-colors hover:bg-(--bg-surface-hover) focus-ring"
              >
                {provider === 'google' ? (
                  <GoogleLogo />
                ) : (
                  <span className="flex h-4 w-4 items-center justify-center rounded-sm bg-[#0a66c2] text-[10px] font-bold text-white" aria-hidden="true">in</span>
                )}
                <span>{provider === 'google' ? 'Google' : 'LinkedIn'}</span>
              </a>
            ))}
          </div>
        </div>
      )}
      {loading && <p className="text-center text-xs text-(--text-muted)" role="status">Checking social sign-in options…</p>}
      {failed && <p className="text-center text-xs text-(--danger-text)" role="status">Social sign-in options could not be loaded.</p>}
    </>
  );
}
