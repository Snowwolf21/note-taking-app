'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Hash, KeyRound, Lock, Mail, User as UserIcon } from 'lucide-react';
import { GoogleLogo } from '@/components/GoogleLogo';
import { Button, Dialog, FormMessage, TextField, type FormStatus } from '@/components/ui';
import { postAuth } from '@/lib/auth-client';
import { newPasswordProblem, PASSWORD_MIN_LENGTH } from '@/lib/password-policy';
import { useAppStore, type AuthModalView as AuthView, type AuthUser } from '@/store/useAppStore';

type OAuthProvider = 'google' | 'linkedin';
type Field = 'email' | 'password' | 'currentPassword' | 'newPassword' | 'code';
/** Views for a signed-in user, which offer no sign-in options. */
const ACCOUNT_VIEWS: AuthView[] = ['changePassword', 'verifyEmail'];

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialView?: AuthView;
  onAuthSuccess: (user: AuthUser) => void | Promise<void>;
  onOpenForgotPassword: () => void;
  oauthError?: string | null;
}

const TITLES: Record<AuthView, string> = {
  login: 'Sign in to Inkwell',
  register: 'Create your account',
  changePassword: 'Change password',
  verifyEmail: 'Verify your email',
};
const SUBMIT_LABELS: Record<AuthView, string> = {
  login: 'Sign in',
  register: 'Create account',
  changePassword: 'Update password',
  verifyEmail: 'Verify email',
};
const FIELDS: Record<AuthView, Field[]> = {
  login: ['email', 'password'],
  register: ['email', 'password'],
  changePassword: ['currentPassword', 'newPassword'],
  verifyEmail: ['code'],
};

function validateField(field: Field, value: string, view: AuthView): string | undefined {
  if (field === 'code') {
    return /^\d{6}$/.test(value.trim()) ? undefined : 'Enter the 6-digit code from the email.';
  }
  if (field === 'email') {
    const normalized = value.trim();
    if (!normalized) return 'Email address is required.';
    if (normalized.length > 254) return 'Email address must be 254 characters or fewer.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      return 'Enter a valid email address, such as name@example.com.';
    }
    return undefined;
  }
  const isNewPassword = field === 'newPassword' || (field === 'password' && view === 'register');
  if (isNewPassword) return newPasswordProblem(value);
  if (!value) return 'Password is required.';
  if (value.length > 128) return 'Password must be 128 characters or fewer.';
  return undefined;
}

export function AuthModal({
  isOpen,
  onClose,
  initialView = 'login',
  onAuthSuccess,
  onOpenForgotPassword,
  oauthError = null,
}: AuthModalProps) {
  const [view, setView] = useState<AuthView>(initialView);
  const [name, setName] = useState('');
  const [values, setValues] = useState<Record<Field, string>>({ email: '', password: '', currentPassword: '', newPassword: '', code: '' });
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<FormStatus | null>(null);
  const [oauthProviders, setOauthProviders] = useState<OAuthProvider[]>([]);
  const [oauthProvidersLoading, setOauthProvidersLoading] = useState(false);
  const [oauthProvidersError, setOauthProvidersError] = useState(false);
  const [resending, setResending] = useState(false);
  const user = useAppStore((state) => state.user);
  const setUser = useAppStore((state) => state.setUser);
  const openAuthModal = useAppStore((state) => state.openAuthModal);

  useEffect(() => {
    if (!isOpen) return;
    setView(initialView);
    setStatus(oauthError ? { kind: 'error', text: oauthError } : null);
    setTouched({});
  }, [initialView, isOpen, oauthError]);

  useEffect(() => {
    if (!isOpen || ACCOUNT_VIEWS.includes(initialView)) return;
    let isCurrent = true;
    setOauthProvidersLoading(true);
    setOauthProvidersError(false);
    fetch('/api/auth/oauth/providers')
      .then(async (response) => {
        if (!response.ok) throw new Error(`Provider discovery failed with status ${response.status}.`);
        const data = await response.json() as { providers?: unknown };
        if (!Array.isArray(data.providers)) throw new Error('Provider discovery returned an invalid response.');
        const available = data.providers.filter(
          (provider): provider is OAuthProvider => provider === 'google' || provider === 'linkedin',
        );
        if (isCurrent) setOauthProviders(available);
      })
      .catch((error: unknown) => {
        console.error('Could not load social sign-in providers:', error);
        if (isCurrent) {
          setOauthProviders([]);
          setOauthProvidersError(true);
        }
      })
      .finally(() => {
        if (isCurrent) setOauthProvidersLoading(false);
      });
    return () => {
      isCurrent = false;
    };
  }, [initialView, isOpen]);

  if (!isOpen) return null;

  const resendCode = async () => {
    setResending(true);
    setStatus(null);
    try {
      const { message } = await postAuth<{ message: string }>('send-verification', {});
      setStatus({ kind: 'success', text: message });
    } catch (error) {
      setStatus({ kind: 'error', text: error instanceof Error ? error.message : 'Something went wrong. Please try again.' });
    } finally {
      setResending(false);
    }
  };

  const switchView = (next: AuthView) => {
    setView(next);
    setStatus(null);
    setTouched({});
  };

  const fieldProps = (field: Field) => ({
    value: values[field],
    error: touched[field] ? validateField(field, values[field], view) : undefined,
    onValueChange: (value: string) => {
      setValues((current) => ({ ...current, [field]: value }));
      setStatus(null);
    },
    onBlur: () => {
      // Leaving an empty field is not a mistake yet; submitting it is.
      if (values[field]) setTouched((current) => ({ ...current, [field]: true }));
    },
  });

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setStatus(null);
    setTouched(Object.fromEntries(FIELDS[view].map((field) => [field, true])));
    if (FIELDS[view].some((field) => validateField(field, values[field], view))) return;

    setLoading(true);
    try {
      const { email, password, currentPassword, newPassword } = values;
      if (view === 'changePassword') {
        await postAuth('change-password', { currentPassword, newPassword });
        setValues((current) => ({ ...current, currentPassword: '', newPassword: '' }));
        setTouched({});
        setStatus({ kind: 'success', text: 'Password updated.' });
        setTimeout(onClose, 1500);
      } else if (view === 'verifyEmail') {
        const { user: verified } = await postAuth<{ user: AuthUser }>('verify-email', { code: values.code.trim() });
        setValues((current) => ({ ...current, code: '' }));
        setTouched({});
        setUser(verified);
        setStatus({ kind: 'success', text: 'Email verified. Thank you!' });
        setTimeout(onClose, 1500);
      } else {
        const { user: authenticated } = await postAuth<{ user: AuthUser }>(view, view === 'register' ? { email, password, name } : { email, password });
        setValues((current) => ({ ...current, password: '' }));
        await onAuthSuccess(authenticated);
        // A new account gets a code by email; ask for it while the email is still open.
        if (view === 'register' && authenticated.emailVerified === false) openAuthModal('verifyEmail');
        else onClose();
      }
    } catch (error) {
      setStatus({ kind: 'error', text: error instanceof Error ? error.message : 'Something went wrong. Please try again.' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog title={TITLES[view]} icon={Lock} onClose={onClose}>
      <FormMessage status={status} />

      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {view === 'verifyEmail' ? (
          <>
            <p className="text-sm text-(--text-muted)">
              We sent a 6-digit code to <span className="font-semibold text-(--text-main)">{user?.email ?? 'your email'}</span>.
              It expires in 30 minutes.
            </p>
            <TextField label="Verification code" icon={Hash} inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="123456" required {...fieldProps('code')} />
          </>
        ) : view === 'changePassword' ? (
          <>
            <TextField label="Current password" icon={KeyRound} type="password" autoComplete="current-password" required {...fieldProps('currentPassword')} />
            <TextField label="New password" icon={KeyRound} type="password" autoComplete="new-password" placeholder={`At least ${PASSWORD_MIN_LENGTH} characters`} required {...fieldProps('newPassword')} />
          </>
        ) : (
          <>
            {view === 'register' && (
              <TextField label="Full name (optional)" icon={UserIcon} autoComplete="name" maxLength={100} value={name} onValueChange={setName} />
            )}
            <TextField label="Email address" icon={Mail} type="email" autoComplete="email" placeholder="you@example.com" required {...fieldProps('email')} />
            <TextField
              label="Password"
              icon={KeyRound}
              type="password"
              autoComplete={view === 'register' ? 'new-password' : 'current-password'}
              placeholder={view === 'register' ? `At least ${PASSWORD_MIN_LENGTH} characters` : undefined}
              required
              labelAction={view === 'login' && (
                <Button variant="link" size="sm" onClick={() => { onClose(); onOpenForgotPassword(); }}>
                  Forgot password?
                </Button>
              )}
              {...fieldProps('password')}
            />
          </>
        )}
        <Button type="submit" size="lg" fullWidth isLoading={loading}>{SUBMIT_LABELS[view]}</Button>
      </form>

      {view === 'verifyEmail' && (
        <div className="flex flex-wrap items-center justify-center gap-x-4 text-sm">
          <Button variant="link" onClick={resendCode} disabled={resending}>
            {resending ? 'Sending…' : 'Send a new code'}
          </Button>
          <Button variant="link" onClick={onClose}>Later</Button>
        </div>
      )}

      {!ACCOUNT_VIEWS.includes(view) && (
        <>
          {oauthProviders.length > 0 && (
            <div className="space-y-3">
              <p className="text-center text-xs text-(--text-muted)">or continue with</p>
              <div className="grid grid-cols-2 gap-3">
                {oauthProviders.map((provider) => (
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
          {oauthProvidersLoading && (
            <p className="text-center text-xs text-(--text-muted)" role="status">Checking social sign-in options…</p>
          )}
          {oauthProvidersError && (
            <p className="text-center text-xs text-(--danger-text)" role="status">Social sign-in options could not be loaded.</p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-x-2 text-sm text-(--text-muted)">
            {view === 'login' ? 'Don’t have an account?' : 'Already have an account?'}
            <Button variant="link" onClick={() => switchView(view === 'login' ? 'register' : 'login')}>
              {view === 'login' ? 'Create one now' : 'Sign in here'}
            </Button>
          </div>
        </>
      )}
    </Dialog>
  );
}
