/**
 * Email delivery for account messages.
 * - Outside production, messages are logged to the console instead of sent, for local testing.
 * - In production, they go through Resend (RESEND_API_KEY); without it, sending fails with a clear error.
 */

import { claimEmail, type EmailKind, type EmailRefusal } from '@/lib/email-budget';
import { recordPaidCall } from '@/server/usage/record';
import { logger } from './logger';

export interface SendEmailResult {
  success: boolean;
  error?: string;
  /** Set when a sending limit stopped the email (see email-budget.ts); nothing reached the provider. */
  refused?: EmailRefusal;
}

interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

async function sendEmail(message: EmailMessage, kind: EmailKind): Promise<SendEmailResult> {
  // Limits apply everywhere, so development and tests behave like production.
  const refused = await claimEmail(message.to, kind);
  if (refused) {
    return {
      success: false,
      refused,
      error: refused === 'recipient'
        ? 'This address has received as many emails from Inkwell as it can today. Please try again tomorrow.'
        : 'Email is temporarily unavailable. Please try again later.',
    };
  }

  // Local development and tests only (never a deploy: Vercel builds previews for production too), so a reset
  // link can be followed without an email account.
  if (process.env.NODE_ENV !== 'production') {
    console.info(`[Email] To ${message.to}: ${message.subject}\n${message.text}`);
    return { success: true };
  }

  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey) {
    logger.warn('Email not sent: RESEND_API_KEY is not configured', { module: 'email', kind });
    return { success: false, error: 'Email delivery service is currently not configured on this server.' };
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || 'Inkwell Notes <auth@inkwell.app>',
        to: [message.to],
        subject: message.subject,
        text: message.text,
        html: message.html,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    await recordPaidCall({ provider: 'resend', feature: kind, ok: response.ok });
    if (!response.ok) {
      // Only the status: Resend's error body can repeat the recipient's address.
      logger.error('Resend refused the email', undefined, { module: 'email', kind, status: response.status });
      return { success: false, error: 'Failed to dispatch email via provider.' };
    }
    return { success: true };
  } catch (error) {
    await recordPaidCall({ provider: 'resend', feature: kind, ok: false });
    logger.error('Email could not reach Resend', error, { module: 'email', kind });
    return { success: false, error: 'Network error communicating with email provider.' };
  }
}

/** Sends the 6-digit code that resets a forgotten password. */
export function sendPasswordResetEmail(email: string, code: string): Promise<SendEmailResult> {
  return sendEmail({
    to: email,
    subject: 'Your Inkwell Password Reset Code',
    text: `Your password reset code is: ${code}\n\nThis code expires in 10 minutes. If you did not request this, please ignore this email.`,
    html: `<p>Your password reset code is: <strong>${code}</strong></p><p>This code expires in 10 minutes. If you did not request this, please ignore this email.</p>`,
  }, 'password-reset');
}

/** Sends the 6-digit code that confirms the account owner receives mail at this address. */
export function sendEmailVerificationCode(email: string, code: string): Promise<SendEmailResult> {
  return sendEmail({
    to: email,
    subject: 'Confirm your Inkwell email address',
    text: `Your Inkwell verification code is: ${code}\n\nThis code expires in 30 minutes. If you did not create an Inkwell account, ignore this email.`,
    html: `<p>Your Inkwell verification code is: <strong>${code}</strong></p><p>This code expires in 30 minutes. If you did not create an Inkwell account, ignore this email.</p>`,
  }, 'verification');
}

export type PasswordChangeReason = 'changed' | 'reset' | 'replaced-by-sign-in';

/** Tells the account owner their password changed, so a change they did not make does not go unnoticed. */
export function sendPasswordChangedEmail(
  email: string,
  details: { reason: PasswordChangeReason; at: Date; provider?: string },
): Promise<SendEmailResult> {
  const when = details.at.toUTCString();
  const what = {
    changed: 'Your Inkwell password was changed from the account settings',
    reset: 'Your Inkwell password was reset with an emailed code',
    'replaced-by-sign-in': `You signed in to Inkwell with ${details.provider ?? 'a sign-in provider'}. Because this email address had not been confirmed, the account's previous password was removed and every other session was signed out`,
  }[details.reason];
  const appUrl = process.env.APP_URL || 'the Inkwell sign-in page';
  const action = `If this was not you, reset your password now from ${appUrl} (choose "Forgot password?") and check your notes.`;
  return sendEmail({
    to: email,
    subject: 'Your Inkwell password was changed',
    text: `${what} on ${when}.\n\n${action}`,
    html: `<p>${escapeHtml(what)} on ${escapeHtml(when)}.</p><p>${escapeHtml(action)}</p>`,
  }, 'security-notice');
}
