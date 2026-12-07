import { db } from '@/lib/db';
import { getLinkedInApiVersion } from '@/lib/linkedin';
import { logger } from '@/lib/logger';
import { decryptAccessToken, encryptAccessToken, getGraphVersion, readProviderJson } from '@/lib/social';
import { recordPaidCall } from '@/server/usage/record';
import { xWeightedLength } from './x-length';

/** Posting one note's text to one connected account, on LinkedIn, Facebook, X or Threads. */

export interface PublishAccount {
  id: string;
  externalId: string;
  accessTokenEncrypted: string;
  refreshTokenEncrypted: string | null;
  expiresAt: Date | null;
}

/** The provider may have posted, but its answer could not be read: retrying could post twice. */
export class UnknownPublishOutcomeError extends Error {
  readonly unknownOutcome = true;
}

const needsReauthorization = (message: string) => Object.assign(new Error(message), { reauthorizationRequired: true });

const post = (url: string, body: string | URLSearchParams, headers: Record<string, string>) =>
  fetch(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(20_000), cache: 'no-store' });

const FORM = { 'Content-Type': 'application/x-www-form-urlencoded' };

/** Reads a provider's JSON answer; one that cannot be read leaves the outcome unknown. */
async function readPostId(response: Response, what: string): Promise<unknown> {
  try {
    return (await readProviderJson<{ id?: unknown }>(response, what)).id;
  } catch (error) {
    throw new UnknownPublishOutcomeError(error instanceof Error ? error.message : `${what} status could not be confirmed.`);
  }
}

/** X access tokens last two hours; one about to expire is renewed first, and the new one stored. */
async function freshXToken(account: PublishAccount, accessToken: string): Promise<string> {
  const expiresSoon = account.expiresAt && account.expiresAt.getTime() < Date.now() + 60_000;
  if (!expiresSoon || !account.refreshTokenEncrypted) return accessToken;

  const clientId = process.env.X_CLIENT_ID;
  if (!clientId) throw new Error('X OAuth client is not configured.');
  const headers: Record<string, string> = { ...FORM };
  if (process.env.X_CLIENT_SECRET) {
    headers.Authorization = `Basic ${Buffer.from(`${clientId}:${process.env.X_CLIENT_SECRET}`).toString('base64')}`;
  }
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    refresh_token: decryptAccessToken(account.refreshTokenEncrypted),
    client_id: clientId,
  });
  const response = await fetch('https://api.x.com/2/oauth2/token', {
    method: 'POST', headers, body, signal: AbortSignal.timeout(15_000), cache: 'no-store',
  });
  if (!response.ok) throw needsReauthorization('X authorization expired. Reconnect this account.');

  const refreshed = await readProviderJson<{ access_token?: unknown; refresh_token?: unknown; expires_in?: unknown }>(response, 'X token refresh');
  if (typeof refreshed.access_token !== 'string' || typeof refreshed.expires_in !== 'number') {
    throw new Error('X token refresh returned an invalid response.');
  }
  await db.socialAccount.update({
    where: { id: account.id },
    data: {
      accessTokenEncrypted: encryptAccessToken(refreshed.access_token),
      refreshTokenEncrypted: typeof refreshed.refresh_token === 'string'
        ? encryptAccessToken(refreshed.refresh_token)
        : account.refreshTokenEncrypted,
      expiresAt: new Date(Date.now() + refreshed.expires_in * 1000),
    },
  });
  return refreshed.access_token;
}

/** Sends the post. Threads needs two calls: create a container, then publish it. */
async function send(provider: string, account: PublishAccount, text: string, token: string): Promise<Response> {
  const externalId = encodeURIComponent(account.externalId);
  switch (provider) {
    case 'LINKEDIN':
      return post('https://api.linkedin.com/rest/posts', JSON.stringify({
        author: `urn:li:person:${account.externalId}`,
        commentary: text,
        visibility: 'PUBLIC',
        distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
        lifecycleState: 'PUBLISHED',
        isReshareDisabledByAuthor: false,
      }), {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'LinkedIn-Version': getLinkedInApiVersion(),
        'X-Restli-Protocol-Version': '2.0.0',
      });
    case 'FACEBOOK':
      return post(`https://graph.facebook.com/${getGraphVersion('facebook')}/${externalId}/feed`,
        new URLSearchParams({ message: text, access_token: token }), FORM);
    case 'X':
      if (xWeightedLength(text) > 280) {
        throw new Error('X posts are limited to 280 weighted characters. Shorten this note or edit its text before publishing.');
      }
      return post('https://api.x.com/2/tweets', JSON.stringify({ text }), { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });
    case 'THREADS': {
      if (Buffer.byteLength(text, 'utf8') > 500) {
        throw new Error('Threads posts are limited to 500 UTF-8 bytes. Shorten this note or edit its text before publishing.');
      }
      const base = `https://graph.threads.net/${getGraphVersion('threads')}/${externalId}`;
      const created = await post(`${base}/threads`, new URLSearchParams({ media_type: 'TEXT', text, access_token: token }), FORM);
      if (!created.ok) return readProviderFailure(created, 'Threads');
      const containerId = await readPostId(created, 'Threads container API');
      if (typeof containerId !== 'string' || !containerId) throw new Error('Threads did not return a publication container ID.');
      return post(`${base}/threads_publish`, new URLSearchParams({ creation_id: containerId, access_token: token }), FORM);
    }
    default:
      throw new Error('This social destination is not supported.');
  }
}

/** Publishes and returns the provider's id for the new post, when it gives one. */
export async function publishToProvider(provider: string, account: PublishAccount, commentary: string, userId: string): Promise<string | null> {
  let accessToken = decryptAccessToken(account.accessTokenEncrypted);
  if (provider === 'X') accessToken = await freshXToken(account, accessToken);
  const response = await send(provider, account, commentary, accessToken);

  // The provider has answered: this is the call that counts against its quota or bill. Checks that fail
  // before it (length limits, missing settings) never reach the provider and are not recorded.
  await recordPaidCall({ provider, feature: 'publish', userId, ok: response.ok });
  if (!response.ok) return readProviderFailure(response, provider);
  if (provider === 'LINKEDIN') return response.headers.get('x-restli-id');
  const id = await readPostId(response, `${provider} publishing API`);
  return typeof id === 'string' ? id : null;
}

async function readProviderFailure(response: Response, provider: string): Promise<never> {
  if (response.status === 401 || response.status === 403) {
    throw Object.assign(
      new Error(`${provider} rejected authorization or publishing access. Reconnect the account or verify app permissions.`),
      { reauthorizationRequired: response.status === 401 }
    );
  }
  if (response.status === 429) throw new Error(`${provider} rate-limited this publish request. Try again later.`);
  logger.error(`${provider} publish request failed with status`, undefined, { status: response.status });
  if (response.status >= 500) {
    throw Object.assign(new Error(`${provider} returned a server error. Check the profile before retrying.`), { unknownOutcome: true });
  }
  throw new Error(`${provider} could not publish this note.`);
}
