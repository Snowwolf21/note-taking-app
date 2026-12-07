'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Hash, KeyRound, Lock, Mail, User as UserIcon } from 'lucide-react';
import { SocialSignIn } from '@/components/auth/SocialSignIn';
import { Button, Dialog, FormMessage, TextField, type FormStatus } from '@/components/ui';
import { postAuth } from '@/lib/auth-client';
import { PASSWORD_MIN_LENGTH } from '@/lib/password-policy';
import { ACCOUNT_VIEWS, FIELDS, SUBMIT_LABELS, TITLES, validateField, type Field } from '@/components/auth/auth-form';
import { useAppStore, type AuthModalView as AuthView, type AuthUser } from '@/store/useAppStore';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialView?: AuthView;
  onAuthSuccess: (user: AuthUser) => void | Promise<void>;
  onOpenForgotPassword: () => void;
  oauthError?: string | null;
}

/** Sign in, create an account, change password or verify email: one dialog, switched by `view`. */
export function AuthModal({ isOpen, onClose, initialView = 'login', onAuthSuccess, onOpenForgotPassword, oauthError = null }: AuthModalProps) {
  const [view, setView] = useState<AuthView>(initialView);
  const [name, setName] = useState('');
  const [values, setValues] = useState<Record<Field, string>>({ email: '', password: '', currentPassword: '', newPassword: '', code: '' });
  const [touched, setTouched] = useState<Partial<Record<Field, boolean>>>({});
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<FormStatus | null>(null);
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
          <SocialSignIn />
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
