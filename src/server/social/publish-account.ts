import type { SocialAccount } from '@prisma/client';
import { db } from '@/lib/db';
import { logger } from '@/lib/logger';
import { publishToProvider } from './providers';

/**
 * One account's part of a publish request. Each attempt is recorded as PENDING before the provider is called,
 * so a repeated request (same requestId) answers with what happened before instead of posting twice.
 */

export interface PublishResult {
  accountId: string;
  provider: string;
  displayName: string | null;
  status: string;
  postId: string | null;
  message: string;
}

const PRIOR_MESSAGES: Record<string, string> = {
  PENDING: 'The result is unknown; check the profile before retrying to avoid duplicates.',
  PUBLISHED: 'Already published for this request.',
};

const hasFlag = (error: unknown, flag: string) =>
  Boolean(error && typeof error === 'object' && flag in error && (error as Record<string, unknown>)[flag]);

/** Network failures and timeouts may have posted: they are UNKNOWN, never FAILED, so nobody blindly retries. */
function statusOf(error: unknown) {
  const unknownOutcome = error instanceof TypeError ||
    (error instanceof Error && error.name === 'TimeoutError') || hasFlag(error, 'unknownOutcome');
  if (unknownOutcome) return 'UNKNOWN';
  return hasFlag(error, 'reauthorizationRequired') ? 'REAUTH_REQUIRED' : 'FAILED';
}

export async function publishToAccount(
  account: SocialAccount,
  request: { userId: string; noteId: string; requestId: string; commentary: string },
): Promise<PublishResult> {
  const result = (status: string, postId: string | null, message: string): PublishResult => ({
    accountId: account.id, provider: account.provider, displayName: account.displayName, status, postId, message,
  });

  const prior = await db.socialPost.findUnique({
    where: { requestId_accountId: { requestId: request.requestId, accountId: account.id } },
    select: { status: true, providerPostId: true },
  });
  if (prior) {
    return result(prior.status, prior.providerPostId,
      PRIOR_MESSAGES[prior.status] ?? 'This request already failed. Start a new explicit publish attempt to retry.');
  }

  const attempt = await db.socialPost.create({
    data: { userId: request.userId, noteId: request.noteId, accountId: account.id, requestId: request.requestId, status: 'PENDING' },
  });
  const record = (data: { status: string; providerPostId?: string | null }) =>
    db.socialPost.update({ where: { id: attempt.id }, data });

  // Only X can renew an expired token by itself.
  if (account.expiresAt && account.expiresAt <= new Date() && !(account.provider === 'X' && account.refreshTokenEncrypted)) {
    await record({ status: 'REAUTH_REQUIRED' });
    return result('REAUTH_REQUIRED', null, 'Authorization has expired. Reconnect this account.');
  }

  try {
    const postId = await publishToProvider(account.provider, account, request.commentary, request.userId);
    await record({ status: 'PUBLISHED', providerPostId: postId });
    return result('PUBLISHED', postId, 'Published successfully.');
  } catch (error) {
    const status = statusOf(error);
    await record({ status });
    if (status === 'UNKNOWN') logger.error(`${account.provider} publish outcome is unknown`, error);
    return result(status, null, error instanceof Error ? error.message : 'The publish result is unknown; check the profile before retrying.');
  }
}
