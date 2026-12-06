'use client';

import { useState, type FormEvent } from 'react';
import { Hash, KeyRound, Mail, RefreshCw } from 'lucide-react';
import { Button, Dialog, FormMessage, TextField, type FormStatus } from '@/components/ui';
import { postAuth } from '@/lib/auth-client';
import { newPasswordProblem, PASSWORD_MIN_LENGTH } from '@/lib/password-policy';

interface ForgotPasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenLogin: () => void;
}

export function ForgotPasswordModal({ isOpen, onClose, onOpenLogin }: ForgotPasswordModalProps) {
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<FormStatus | null>(null);

  if (!isOpen) return null;

  const submit = async (event: FormEvent, request: () => Promise<void>) => {
    event.preventDefault();
    setStatus(null);
    setLoading(true);
    try {
      await request();
    } catch (error) {
      setStatus({ kind: 'error', text: error instanceof Error ? error.message : 'Something went wrong. Please try again.' });
    } finally {
      setLoading(false);
    }
  };

  const requestCode = async () => {
    await postAuth('forgot-password', { email });
    setStep('code');
    setStatus({ kind: 'success', text: 'A reset code has been sent to your email. Enter it below.' });
  };

  const resetPassword = async () => {
    const problem = newPasswordProblem(newPassword);
    if (problem) throw new Error(problem);
    await postAuth('reset-password', { email, code: code.trim(), newPassword });
    setStatus({ kind: 'success', text: 'Your password has been reset. Sign in with the new one.' });
    setTimeout(() => {
      setStep('email');
      setCode('');
      setNewPassword('');
      setStatus(null);
      onClose();
      onOpenLogin();
    }, 2000);
  };

  return (
    <Dialog title="Reset your password" icon={RefreshCw} onClose={onClose}>
      <FormMessage status={status} />

      {step === 'email' ? (
        <form onSubmit={(event) => void submit(event, requestCode)} className="space-y-4">
          <p className="text-sm text-(--text-muted)">Enter the email address of your account and we’ll send you a 6-digit code.</p>
          <TextField label="Email address" icon={Mail} type="email" autoComplete="email" placeholder="you@example.com" required value={email} onValueChange={setEmail} />
          <Button type="submit" size="lg" fullWidth isLoading={loading}>Send reset code</Button>
        </form>
      ) : (
        <form onSubmit={(event) => void submit(event, resetPassword)} className="space-y-4">
          <TextField label="6-digit code" icon={Hash} inputMode="numeric" autoComplete="one-time-code" placeholder="123456" required value={code} onValueChange={setCode} />
          <TextField label="New password" icon={KeyRound} type="password" autoComplete="new-password" placeholder={`At least ${PASSWORD_MIN_LENGTH} characters`} required value={newPassword} onValueChange={setNewPassword} />
          <Button type="submit" size="lg" fullWidth isLoading={loading}>Save new password</Button>
          <Button variant="link" fullWidth onClick={() => { setStep('email'); setStatus(null); }}>Send a new code</Button>
        </form>
      )}

      <div className="flex flex-wrap items-center justify-center gap-x-2 text-sm text-(--text-muted)">
        Remembered your password?
        <Button variant="link" onClick={() => { onClose(); onOpenLogin(); }}>Back to sign in</Button>
      </div>
    </Dialog>
  );
}
