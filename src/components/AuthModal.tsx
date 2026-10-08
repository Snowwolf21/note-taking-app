'use client';

import React, { useState, useEffect, useRef } from 'react';
import { X, Lock, Mail, User as UserIcon, KeyRound, AlertCircle, CheckCircle2 } from 'lucide-react';
import { useDialogFocus } from '@/hooks/useDialogFocus';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialView?: 'login' | 'register' | 'changePassword';
  onAuthSuccess: (user: any) => void;
  onOpenForgotPassword: () => void;
  oauthError?: string | null;
}

type AuthOAuthProvider = 'google' | 'linkedin';
type CredentialField = 'email' | 'password';
type CredentialErrors = Partial<Record<CredentialField, string>>;

function validateCredentialField(
  field: CredentialField,
  value: string,
  currentView: 'login' | 'register',
): string | undefined {
  if (field === 'email') {
    const normalized = value.trim();
    if (!normalized) return 'Email address is required.';
    if (normalized.length > 254) return 'Email address must be 254 characters or fewer.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
      return 'Enter a valid email address, such as name@example.com.';
    }
    return undefined;
  }

  if (!value) return 'Password is required.';
  if (value.length > 128) return 'Password must be 128 characters or fewer.';
  if (currentView === 'register' && value.length < 6) {
    return 'Password must be at least 6 characters.';
  }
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
  const [view, setView] = useState<'login' | 'register' | 'changePassword'>(initialView);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [credentialErrors, setCredentialErrors] = useState<CredentialErrors>({});
  const [touchedFields, setTouchedFields] = useState<Partial<Record<CredentialField, boolean>>>({});
  const [success, setSuccess] = useState<string | null>(null);
  const [oauthProviders, setOauthProviders] = useState<AuthOAuthProvider[]>([]);
  const [oauthProvidersLoading, setOauthProvidersLoading] = useState(false);
  const [oauthProvidersError, setOauthProvidersError] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(isOpen, dialogRef, onClose);

  useEffect(() => {
    if (isOpen) {
      setView(initialView);
      setError(oauthError);
      setCredentialErrors({});
      setTouchedFields({});
      setSuccess(null);
    }
  }, [initialView, isOpen, oauthError]);

  useEffect(() => {
    if (!isOpen || initialView === 'changePassword') return;
    let isCurrent = true;
    setOauthProvidersLoading(true);
    setOauthProvidersError(false);
    fetch('/api/auth/oauth/providers')
      .then(async (response) => {
        if (!response.ok) throw new Error(`Provider discovery failed with status ${response.status}.`);
        const data = await response.json() as { providers?: unknown };
        if (!Array.isArray(data.providers)) throw new Error('Provider discovery returned an invalid response.');
        const available = data.providers.filter(
          (provider): provider is AuthOAuthProvider => provider === 'google' || provider === 'linkedin',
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (view === 'login' || view === 'register') {
      const nextErrors: CredentialErrors = {
        email: validateCredentialField('email', email, view),
        password: validateCredentialField('password', password, view),
      };
      setCredentialErrors(nextErrors);
      setTouchedFields({ email: true, password: true });
      if (nextErrors.email || nextErrors.password) return;
    }

    setLoading(true);

    try {
      if (view === 'register') {
        const res = await fetch('/api/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'register', email, password, name }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Registration failed');
        onAuthSuccess(data.user);
        onClose();
      } else if (view === 'login') {
        const res = await fetch('/api/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'login', email, password }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Login failed');
        onAuthSuccess(data.user);
        onClose();
      } else if (view === 'changePassword') {
        if (!currentPassword || !newPassword) {
          setError('Please fill in both current and new password.');
          setLoading(false);
          return;
        }
        if (newPassword.length < 6) {
          setError('New password must be at least 6 characters.');
          setLoading(false);
          return;
        }

        const res = await fetch('/api/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'change-password', currentPassword, newPassword }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Failed to change password');
        setSuccess('Password updated successfully!');
        setTimeout(() => onClose(), 1500);
      }
    } catch (err: any) {
      setError(err.message || 'An unexpected error occurred.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="motion-fade-in fixed inset-0 z-60 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      tabIndex={-1}
    >
      <div className="motion-dialog-enter w-full max-w-md bg-(--bg-surface) border border-(--border-color) rounded-xl shadow-2xl overflow-hidden p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-(--border-color) pb-3">
          <h2 id="auth-modal-title" className="text-xl font-bold text-(--text-main) flex items-center space-x-2">
            <Lock className="w-5 h-5 text-(--primary)" />
            <span>
              {view === 'login' && 'Sign In to Inkwell'}
              {view === 'register' && 'Create Your Account'}
              {view === 'changePassword' && 'Change Password'}
            </span>
          </h2>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-(--text-muted) hover:text-(--text-main) hover:bg-(--bg-surface-hover) focus-ring"
            aria-label="Close authentication modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-lg text-red-500 text-sm flex items-center space-x-2">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-emerald-500 text-sm flex items-center space-x-2">
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            <span>{success}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          {view === 'register' && (
            <div className="space-y-2">
              <label className="text-sm font-bold text-(--text-main) block">Full Name (Optional)</label>
              <div className="relative">
                <UserIcon className="w-5 h-5 absolute left-3 top-3 text-(--text-muted)" />
                <input
                  type="text"
                  placeholder="Sarah Jenkins"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full pl-10 pr-3.5 py-2.5 text-base bg-(--bg-card) border border-(--border-color) rounded-xl text-(--text-main) placeholder-(--text-muted)/60 focus-ring"
                />
              </div>
            </div>
          )}

          {(view === 'login' || view === 'register') && (
            <>
              <div className="space-y-2">
                <label htmlFor="auth-email" className="text-sm font-bold text-(--text-main) block">Email Address *</label>
                <div className="relative">
                  <Mail className="w-5 h-5 absolute left-3 top-3 text-(--text-muted)" />
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => {
                      const value = e.target.value;
                      setEmail(value);
                      setError(null);
                      if (touchedFields.email) {
                        setCredentialErrors((current) => ({
                          ...current,
                          email: validateCredentialField('email', value, view),
                        }));
                      }
                    }}
                    onBlur={(e) => {
                      setTouchedFields((current) => ({ ...current, email: true }));
                      setCredentialErrors((current) => ({
                        ...current,
                        email: validateCredentialField('email', e.target.value, view),
                      }));
                    }}
                    aria-invalid={Boolean(credentialErrors.email)}
                    aria-describedby={credentialErrors.email ? 'auth-email-error' : undefined}
                    className={`w-full pl-10 pr-3.5 py-2.5 text-base bg-(--bg-card) border rounded-xl text-(--text-main) placeholder-(--text-muted)/60 focus-ring ${
                      credentialErrors.email ? 'border-red-500 focus-visible:ring-red-500' : 'border-(--border-color)'
                    }`}
                  />
                </div>
                {credentialErrors.email && (
                  <p id="auth-email-error" className="text-xs leading-relaxed text-red-400" role="alert">
                    {credentialErrors.email}
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label htmlFor="auth-password" className="text-sm font-bold text-(--text-main) block">Password *</label>
                  {view === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenForgotPassword();
                      }}
                      className="text-xs font-semibold text-(--primary) hover:underline btn-interactive focus-ring"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <KeyRound className="w-5 h-5 absolute left-3 top-3 text-(--text-muted)" />
                  <input
                    id="auth-password"
                    type="password"
                    autoComplete={view === 'register' ? 'new-password' : 'current-password'}
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => {
                      const value = e.target.value;
                      setPassword(value);
                      setError(null);
                      if (touchedFields.password) {
                        setCredentialErrors((current) => ({
                          ...current,
                          password: validateCredentialField('password', value, view),
                        }));
                      }
                    }}
                    onBlur={(e) => {
                      setTouchedFields((current) => ({ ...current, password: true }));
                      setCredentialErrors((current) => ({
                        ...current,
                        password: validateCredentialField('password', e.target.value, view),
                      }));
                    }}
                    aria-invalid={Boolean(credentialErrors.password)}
                    aria-describedby={credentialErrors.password ? 'auth-password-error' : undefined}
                    className={`w-full pl-10 pr-3.5 py-2.5 text-base bg-(--bg-card) border rounded-xl text-(--text-main) placeholder-(--text-muted)/60 focus-ring ${
                      credentialErrors.password ? 'border-red-500 focus-visible:ring-red-500' : 'border-(--border-color)'
                    }`}
                  />
                </div>
                {credentialErrors.password && (
                  <p id="auth-password-error" className="text-xs leading-relaxed text-red-400" role="alert">
                    {credentialErrors.password}
                  </p>
                )}
              </div>
            </>
          )}

          {view === 'changePassword' && (
            <>
              <div className="space-y-2">
                <label className="text-sm font-bold text-(--text-main) block">Current Password *</label>
                <div className="relative">
                  <KeyRound className="w-5 h-5 absolute left-3 top-3 text-(--text-muted)" />
                  <input
                    type="password"
                    required
                    placeholder="••••••••"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full pl-10 pr-3.5 py-2.5 text-base bg-(--bg-card) border border-(--border-color) rounded-xl text-(--text-main) placeholder-(--text-muted)/60 focus-ring"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-bold text-(--text-main) block">New Password *</label>
                <div className="relative">
                  <KeyRound className="w-5 h-5 absolute left-3 top-3 text-(--text-muted)" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    placeholder="At least 6 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className="w-full pl-10 pr-3.5 py-2.5 text-base bg-(--bg-card) border border-(--border-color) rounded-xl text-(--text-main) placeholder-(--text-muted)/60 focus-ring"
                  />
                </div>
              </div>
            </>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 px-4 bg-(--primary) text-(--primary-contrast) font-extrabold rounded-xl hover:opacity-90 btn-interactive focus-ring disabled:opacity-50 text-base shadow-md"
          >
            {loading
              ? 'Processing...'
              : view === 'login'
              ? 'Sign In'
              : view === 'register'
              ? 'Create Account'
              : 'Update Password'}
          </button>
        </form>

        {(view === 'login' || view === 'register') && (
          <div className="space-y-3">
            {oauthProviders.length > 0 && (
              <>
                <div className="relative flex items-center">
                  <div className="w-full border-t border-(--border-color)" />
                  <span className="absolute left-1/2 -translate-x-1/2 bg-(--bg-surface) px-3 text-xs text-(--text-muted)">
                    or continue with
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {oauthProviders.map((provider) => (
                    <button
                      key={provider}
                      type="button"
                      disabled={loading}
                      onClick={() => {
                        window.location.assign(`/api/auth/oauth/${provider}`);
                      }}
                      className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-(--border-color) bg-(--bg-card) px-3 py-2 text-sm font-semibold text-(--text-main) transition-colors hover:bg-(--bg-surface-hover) focus-ring disabled:opacity-50"
                    >
                      {provider === 'google' ? (
                        <svg viewBox="0 0 48 48" className="h-4 w-4" aria-hidden="true">
                          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z" transform="translate(0 4)" />
                          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.93c-.58 2.96-2.25 5.48-4.73 7.18l7.64 5.93c4.46-4.13 7.14-10.2 7.14-17.58Z" transform="translate(0 0)" />
                          <path fill="#FBBC05" d="M10.53 28.59a14.4 14.4 0 0 1 0-9.18l-7.98-6.19a23.9 23.9 0 0 0 0 21.56l7.98-6.19Z" transform="translate(0 4)" />
                          <path fill="#34A853" d="M24 48c6.47 0 11.9-2.13 15.84-5.87l-7.64-5.93c-2.13 1.43-4.85 2.27-8.2 2.27-6.26 0-11.57-4.22-13.46-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z" transform="translate(0 0)" />
                        </svg>
                      ) : (
                        <span className="flex h-4 w-4 items-center justify-center rounded-sm bg-[#0a66c2] text-[10px] font-bold text-white" aria-hidden="true">in</span>
                      )}
                      <span>{provider === 'google' ? 'Google' : 'LinkedIn'}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
            {oauthProvidersLoading && (
              <p className="text-center text-xs text-(--text-muted)" role="status">
                Checking social sign-in options…
              </p>
            )}
            {oauthProvidersError && (
              <p className="text-center text-xs text-red-400" role="status">
                Social sign-in options could not be loaded.
              </p>
            )}
          </div>
        )}

        {view !== 'changePassword' && (
          <div className="text-center pt-2 text-sm text-(--text-muted)">
            {view === 'login' ? (
              <p>
                Don't have an account?{' '}
                <button
                  onClick={() => {
                    setView('register');
                    setError(null);
                    setCredentialErrors({});
                    setTouchedFields({});
                  }}
                  className="font-bold text-(--primary) hover:underline btn-interactive focus-ring"
                >
                  Create one now
                </button>
              </p>
            ) : (
              <p>
                Already have an account?{' '}
                <button
                  onClick={() => {
                    setView('login');
                    setError(null);
                    setCredentialErrors({});
                    setTouchedFields({});
                  }}
                  className="font-bold text-(--primary) hover:underline btn-interactive focus-ring"
                >
                  Sign in here
                </button>
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
