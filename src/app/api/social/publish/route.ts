import { markdownToPlainText } from '@/lib/markdown-plain-text';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { checkSession } from '@/lib/session-user';
import { db } from '@/lib/db';
import {
  decryptAccessToken,
  encryptAccessToken,
  getGraphVersion,
  isSameOriginSocialRequest,
  readProviderJson,
} from '@/lib/social';
import { getLinkedInApiVersion } from '@/lib/linkedin';
import { checkRateLimit } from '@/lib/rate-limit';
import { recordPaidCall } from '@/server/usage/record';
import { PUBLISH_LIMITS } from '@/lib/social-limits';
import { logger } from '@/lib/logger';
import { createErrorResponse } from '@/lib/api-response';
import { withRequestContext } from '@/lib/request-context';

const PublishSchema = z.object({
  noteId: z.string().uuid(),
  accountIds: z.array(z.string().uuid()).min(1).max(20),
  requestId: z.string().uuid(),
});

interface ProviderPostResponse {
  id?: unknown;
}

class UnknownPublishOutcomeError extends Error {
  readonly unknownOutcome = true;
}

function xWeightedLength(text: string): number {
  const withoutUrls = text.replace(/https?:\/\/\S+/gi, 'x'.repeat(23));
  let length = 0;
  for (const character of withoutUrls) {
    const codePoint = character.codePointAt(0) ?? 0;
    const isWide =
      codePoint >= 0x1100 &&
      (codePoint <= 0x115f ||
        codePoint === 0x2329 ||
        codePoint === 0x232a ||
        (codePoint >= 0x2e80 && codePoint <= 0xa4cf && codePoint !== 0x303f) ||
        (codePoint >= 0xac00 && codePoint <= 0xd7a3) ||
        (codePoint >= 0xf900 && codePoint <= 0xfaff) ||
        (codePoint >= 0xfe10 && codePoint <= 0xfe19) ||
        (codePoint >= 0xfe30 && codePoint <= 0xfe6f) ||
        (codePoint >= 0xff00 && codePoint <= 0xff60) ||
        (codePoint >= 0xffe0 && codePoint <= 0xffe6) ||
        codePoint > 0xffff);
    length += isWide ? 2 : 1;
  }
  return length;
}

async function publishToProvider(
  provider: string,
  account: {
    id: string;
    externalId: string;
    accessTokenEncrypted: string;
    refreshTokenEncrypted: string | null;
    expiresAt: Date | null;
  },
  commentary: string,
  userId: string,
): Promise<string | null> {
  let accessToken = decryptAccessToken(account.accessTokenEncrypted);
  if (
    provider === 'X' &&
    account.expiresAt &&
    account.expiresAt.getTime() < Date.now() + 60_000 &&
    account.refreshTokenEncrypted
  ) {
    const clientId = process.env.X_CLIENT_ID;
    if (!clientId) throw new Error('X OAuth client is not configured.');
    const refreshToken = decryptAccessToken(account.refreshTokenEncrypted);
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      client_id: clientId,
    });
    const headers = new Headers({ 'Content-Type': 'application/x-www-form-urlencoded' });
    if (process.env.X_CLIENT_SECRET) {
      headers.set(
        'Authorization',
        `Basic ${Buffer.from(`${clientId}:${process.env.X_CLIENT_SECRET}`).toString('base64')}`
      );
    }
    const refreshResponse = await fetch('https://api.x.com/2/oauth2/token', {
      method: 'POST',
      headers,
      body,
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    });
    if (!refreshResponse.ok) {
      throw Object.assign(new Error('X authorization expired. Reconnect this account.'), {
        reauthorizationRequired: true,
      });
    }
    const refreshed = await readProviderJson<{
      access_token?: unknown;
      refresh_token?: unknown;
      expires_in?: unknown;
    }>(refreshResponse, 'X token refresh');
    if (typeof refreshed.access_token !== 'string' || typeof refreshed.expires_in !== 'number') {
      throw new Error('X token refresh returned an invalid response.');
    }
    accessToken = refreshed.access_token;
    await db.socialAccount.update({
      where: { id: account.id },
      data: {
        accessTokenEncrypted: encryptAccessToken(accessToken),
        refreshTokenEncrypted: typeof refreshed.refresh_token === 'string'
          ? encryptAccessToken(refreshed.refresh_token)
          : account.refreshTokenEncrypted,
        expiresAt: new Date(Date.now() + refreshed.expires_in * 1000),
      },
    });
  }
  let response: Response;
  if (provider === 'LINKEDIN') {
    const apiVersion = getLinkedInApiVersion();
    response = await fetch('https://api.linkedin.com/rest/posts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
        'LinkedIn-Version': apiVersion,
        'X-Restli-Protocol-Version': '2.0.0',
      },
      body: JSON.stringify({
        author: `urn:li:person:${account.externalId}`,
        commentary,
        visibility: 'PUBLIC',
        distribution: {
          feedDistribution: 'MAIN_FEED',
          targetEntities: [],
          thirdPartyDistributionChannels: [],
        },
        lifecycleState: 'PUBLISHED',
        isReshareDisabledByAuthor: false,
      }),
      signal: AbortSignal.timeout(20_000),
      cache: 'no-store',
    });
  } else if (provider === 'FACEBOOK') {
    const body = new URLSearchParams({ message: commentary, access_token: accessToken });
    response = await fetch(
      `https://graph.facebook.com/${getGraphVersion('facebook')}/${encodeURIComponent(account.externalId)}/feed`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body,
        signal: AbortSignal.timeout(20_000),
        cache: 'no-store',
      }
    );
  } else if (provider === 'X') {
    if (xWeightedLength(commentary) > 280) {
      throw new Error('X posts are limited to 280 weighted characters. Shorten this note or edit its text before publishing.');
    }
    response = await fetch('https://api.x.com/2/tweets', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: commentary }),
      signal: AbortSignal.timeout(20_000),
      cache: 'no-store',
    });
  } else if (provider === 'THREADS') {
    if (Buffer.byteLength(commentary, 'utf8') > 500) {
      throw new Error('Threads posts are limited to 500 UTF-8 bytes. Shorten this note or edit its text before publishing.');
    }
    const graphVersion = getGraphVersion('threads');
    const createBody = new URLSearchParams({
      media_type: 'TEXT',
      text: commentary,
      access_token: accessToken,
    });
    const createResponse = await fetch(
      `https://graph.threads.net/${graphVersion}/${encodeURIComponent(account.externalId)}/threads`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: createBody,
        signal: AbortSignal.timeout(20_000),
        cache: 'no-store',
      }
    );
    if (!createResponse.ok) return readProviderFailure(createResponse, 'Threads');
    let container: ProviderPostResponse;
    try {
      container = await readProviderJson<ProviderPostResponse>(createResponse, 'Threads container API');
    } catch (error) {
      throw new UnknownPublishOutcomeError(
        error instanceof Error ? error.message : 'Threads container status could not be confirmed.'
      );
    }
    if (typeof container.id !== 'string' || !container.id) {
      throw new Error('Threads did not return a publication container ID.');
    }
    const publishBody = new URLSearchParams({
      creation_id: container.id,
      access_token: accessToken,
    });
    response = await fetch(
      `https://graph.threads.net/${graphVersion}/${encodeURIComponent(account.externalId)}/threads_publish`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: publishBody,
        signal: AbortSignal.timeout(20_000),
        cache: 'no-store',
      }
    );
  } else {
    throw new Error('This social destination is not supported.');
  }

  // The provider has answered: this is the call that counts against its quota or bill. Checks that fail
  // before it (length limits, missing settings) never reach the provider and are not recorded.
  await recordPaidCall({ provider, feature: 'publish', userId, ok: response.ok });
  if (!response.ok) return readProviderFailure(response, provider);
  if (provider === 'LINKEDIN') return response.headers.get('x-restli-id');
  let result: ProviderPostResponse;
  try {
    result = await readProviderJson<ProviderPostResponse>(response, `${provider} publishing API`);
  } catch (error) {
    throw new UnknownPublishOutcomeError(
      error instanceof Error ? error.message : `${provider} publish status could not be confirmed.`
    );
  }
  return typeof result.id === 'string' ? result.id : null;
}

async function readProviderFailure(response: Response, provider: string): Promise<never> {
  if (response.status === 401 || response.status === 403) {
    throw Object.assign(
      new Error(`${provider} rejected authorization or publishing access. Reconnect the account or verify app permissions.`),
      { reauthorizationRequired: response.status === 401 }
    );
  }
  if (response.status === 429) {
    throw new Error(`${provider} rate-limited this publish request. Try again later.`);
  }
  logger.error(`${provider} publish request failed with status`, undefined, { status: response.status });
  if (response.status >= 500) {
    throw Object.assign(
      new Error(`${provider} returned a server error. Check the profile before retrying.`),
      { unknownOutcome: true }
    );
  }
  throw new Error(`${provider} could not publish this note.`);
}

async function handlePOST(request: Request) {
  const reqId = request.headers.get('x-request-id') || undefined;
  const log = logger.child({ module: 'api/social/publish', requestId: reqId });

  if (!isSameOriginSocialRequest(request)) {
    return createErrorResponse('Cross-origin request rejected.', 403, reqId);
  }

  const session = await checkSession(reqId);
  if (!session.ok) return session.response;
  const { user } = session;
  if (!user) {
    return createErrorResponse('Sign in to publish to social networks.', 401, reqId);
  }

  let refusedWindow: { limit: number; windowMs: number } | null = null;
  try {
    for (const [name, window] of [['minute', PUBLISH_LIMITS.perMinute], ['hour', PUBLISH_LIMITS.perHour]] as const) {
      if (!(await checkRateLimit(`social-publish:${name}:${user.id}`, window))) { refusedWindow = window; break; }
    }
  } catch (error) {
    log.error('Could not verify social publishing rate limit', error);
    return createErrorResponse('Publishing is unavailable because request protection could not be verified.', 503, reqId);
  }
  if (refusedWindow) {
    log.warn('Social publish rate limit triggered', { userId: user.id, windowMs: refusedWindow.windowMs });
    const hourly = refusedWindow.windowMs > 60_000;
    const res = createErrorResponse(`Too many publish attempts. Try again in ${hourly ? 'an hour' : 'a minute'}.`, 429, reqId);
    res.headers.set('Retry-After', String(refusedWindow.windowMs / 1000));
    return res;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const parsed = PublishSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  }

  try {
    const [note, accounts] = await Promise.all([
      db.note.findFirst({ where: { id: parsed.data.noteId, userId: user.id, deletedAt: null } }),
      db.socialAccount.findMany({
        where: { userId: user.id, id: { in: parsed.data.accountIds } },
      }),
    ]);
    if (!note) {
      return NextResponse.json({ error: 'Note not found.' }, { status: 404 });
    }
    if (accounts.length !== new Set(parsed.data.accountIds).size) {
      return NextResponse.json({ error: 'One or more selected social destinations are no longer connected.' }, { status: 409 });
    }
    // Counted from the posts themselves, so it holds across server instances and a refused request costs nothing.
    // A repeated request (same requestId) only answers with what happened before: its posts are not new.
    const [postedToday, alreadyAttempted] = await Promise.all([
      db.socialPost.count({ where: { userId: user.id, createdAt: { gte: new Date(Date.now() - 24 * 60 * 60_000) } } }),
      db.socialPost.count({ where: { userId: user.id, requestId: parsed.data.requestId } }),
    ]);
    if (postedToday + accounts.length - alreadyAttempted > PUBLISH_LIMITS.postsPerDay) {
      const left = Math.max(0, PUBLISH_LIMITS.postsPerDay - postedToday);
      const res = createErrorResponse(`You can publish ${PUBLISH_LIMITS.postsPerDay} posts a day; ${left} left today. Choose fewer accounts or try again tomorrow.`, 429, reqId);
      res.headers.set('Retry-After', String(24 * 60 * 60));
      return res;
    }
    const commentary = `${note.title.trim()}\n\n${markdownToPlainText(note.content)}`.trim();
    if (!note.title.trim() || !note.content.trim()) {
      return NextResponse.json({ error: 'A title and content are required before publishing.' }, { status: 400 });
    }

    const results = await Promise.all(accounts.map(async (account) => {
      const prior = await db.socialPost.findUnique({
        where: {
          requestId_accountId: {
            requestId: parsed.data.requestId,
            accountId: account.id,
          },
        },
        select: { status: true, providerPostId: true },
      });
      if (prior) {
        return {
          accountId: account.id,
          provider: account.provider,
          displayName: account.displayName,
          status: prior.status,
          postId: prior.providerPostId,
          message: prior.status === 'PENDING'
            ? 'The result is unknown; check the profile before retrying to avoid duplicates.'
            : prior.status === 'PUBLISHED'
              ? 'Already published for this request.'
              : 'This request already failed. Start a new explicit publish attempt to retry.',
        };
      }

      const attempt = await db.socialPost.create({
        data: {
          userId: user.id,
          noteId: note.id,
          accountId: account.id,
          requestId: parsed.data.requestId,
          status: 'PENDING',
        },
      });
      if (
        account.expiresAt &&
        account.expiresAt <= new Date() &&
        !(account.provider === 'X' && account.refreshTokenEncrypted)
      ) {
        await db.socialPost.update({
          where: { id: attempt.id },
          data: { status: 'REAUTH_REQUIRED' },
        });
        return {
          accountId: account.id,
          provider: account.provider,
          displayName: account.displayName,
          status: 'REAUTH_REQUIRED',
          postId: null,
          message: 'Authorization has expired. Reconnect this account.',
        };
      }

      try {
        const postId = await publishToProvider(account.provider, account, commentary, user.id);
        await db.socialPost.update({
          where: { id: attempt.id },
          data: { status: 'PUBLISHED', providerPostId: postId },
        });
        return {
          accountId: account.id,
          provider: account.provider,
          displayName: account.displayName,
          status: 'PUBLISHED',
          postId,
          message: 'Published successfully.',
        };
      } catch (error) {
        const unknownOutcome = error instanceof TypeError ||
          (error instanceof Error && error.name === 'TimeoutError') ||
          Boolean(error && typeof error === 'object' && 'unknownOutcome' in error && error.unknownOutcome);
        const status = unknownOutcome
          ? 'UNKNOWN'
          : error && typeof error === 'object' && 'reauthorizationRequired' in error && error.reauthorizationRequired
            ? 'REAUTH_REQUIRED'
            : 'FAILED';
        await db.socialPost.update({
          where: { id: attempt.id },
          data: { status },
        });
        if (unknownOutcome) {
          logger.error(`${account.provider} publish outcome is unknown`, error);
        }
        return {
          accountId: account.id,
          provider: account.provider,
          displayName: account.displayName,
          status,
          postId: null,
          message: error instanceof Error
            ? error.message
            : 'The publish result is unknown; check the profile before retrying.',
        };
      }
    }));

    return NextResponse.json({
      success: results.every((result) => result.status === 'PUBLISHED'),
      results,
    }, {
      headers: reqId ? { 'x-request-id': reqId } : undefined,
    });
  } catch (error) {
    logger.error('Error publishing to social destinations', error, { requestId: reqId });
    return createErrorResponse('Could not process the social publishing request.', 500, reqId);
  }
}

export const POST = withRequestContext(handlePOST);
