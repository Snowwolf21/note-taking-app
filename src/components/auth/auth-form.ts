import { newPasswordProblem } from '@/lib/password-policy';
import type { AuthModalView as AuthView } from '@/store/useAppStore';

/** What each view of the sign-in dialog asks for, and how each field is checked before sending. */

export type Field = 'email' | 'password' | 'currentPassword' | 'newPassword' | 'code';
/** Views for a signed-in user, which offer no sign-in options. */
export const ACCOUNT_VIEWS: AuthView[] = ['changePassword', 'verifyEmail'];

export const TITLES: Record<AuthView, string> = {
  login: 'Sign in to Inkwell',
  register: 'Create your account',
  changePassword: 'Change password',
  verifyEmail: 'Verify your email',
};
export const SUBMIT_LABELS: Record<AuthView, string> = {
  login: 'Sign in',
  register: 'Create account',
  changePassword: 'Update password',
  verifyEmail: 'Verify email',
};
export const FIELDS: Record<AuthView, Field[]> = {
  login: ['email', 'password'],
  register: ['email', 'password'],
  changePassword: ['currentPassword', 'newPassword'],
  verifyEmail: ['code'],
};

export function validateField(field: Field, value: string, view: AuthView): string | undefined {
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
