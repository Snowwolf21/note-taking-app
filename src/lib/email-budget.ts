import { createHash } from 'node:crypto';
import { checkRateLimit } from '@/lib/rate-limit';
import { logger } from '@/lib/logger';

/**
 * Every email costs money and, sent to someone who did not ask for it, reputation: enough bounces and spam
 * complaints and the provider suspends the account, and then nobody can reset a password. So sending is
 * bounded three ways: per recipient, per network address that asks (see apiRoute's dailyLimit), and in total.
 */
const DAY = 24 * 60 * 60_000;

export type EmailKind = 'verification' | 'password-reset' | 'security-notice';

export const EMAIL_LIMITS = {
  /** Emails one address receives in a day, all kinds together. */
  perRecipientPerDay: 5,
  /** Requests that can send email, from one network address in a day (register, reset, resend code). */
  triggersPerAddressPerDay: 20,
};

/** The most emails the app sends in a day. EMAIL_DAILY_BUDGET overrides it: set it below your plan's limit. */
export function dailyEmailBudget(): number {
  const configured = Number(process.env.EMAIL_DAILY_BUDGET);
  return Number.isSafeInteger(configured) && configured > 0 ? configured : 300;
}

export type EmailRefusal = 'recipient' | 'budget';

const recipientKey = (to: string) => `email-to:${createHash('sha256').update(to.trim().toLowerCase()).digest('hex')}`;
const BUDGET_KEY = 'email-budget';

/** Whether the daily budget has room left, without using any of it. */
export async function emailBudgetAvailable(): Promise<boolean> {
  return checkRateLimit(BUDGET_KEY, { limit: dailyEmailBudget(), windowMs: DAY, peek: true });
}

/**
 * Counts one email to `to`, or says why it must not be sent. Security notices are counted but never refused:
 * someone whose password changed must hear about it, and nobody else can trigger them in bulk.
 */
export async function claimEmail(to: string, kind: EmailKind): Promise<EmailRefusal | null> {
  const mandatory = kind === 'security-notice';
  if (!(await checkRateLimit(recipientKey(to), { limit: EMAIL_LIMITS.perRecipientPerDay, windowMs: DAY })) && !mandatory) {
    logger.warn('Email refused: daily limit for this recipient reached', { module: 'email', kind });
    return 'recipient';
  }
  if (!(await checkRateLimit(BUDGET_KEY, { limit: dailyEmailBudget(), windowMs: DAY })) && !mandatory) {
    logger.error('Email refused: the daily email budget is used up', undefined, { module: 'email', kind, budget: dailyEmailBudget() });
    return 'budget';
  }
  return null;
}
