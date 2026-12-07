import { db } from '@/lib/db';
import { encryptAccessToken } from '@/lib/linkedin';
import { logger } from '@/lib/logger';
import { getGraphVersion, getSocialProviderConfig, readProviderJson } from '@/lib/social';

/**
 * Finishing an OAuth connection for Facebook, X or Threads: trade the code for a token, find the account(s) it
 * may post as, and store them with the token encrypted. Returns the result shown to the user.
 */

type Provider = 'facebook' | 'x' | 'threads';
type Config = ReturnType<typeof getSocialProviderConfig>;
export type ConnectResult = 'connected' | 'connection_failed' | 'no_eligible_accounts';

interface TokenResponse { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown }
interface Profile { id?: unknown; name?: unknown; username?: unknown }
interface Page { id?: unknown; name?: unknown; access_token?: unknown; tasks?: unknown }

const FORM = { 'Content-Type': 'application/x-www-form-urlencoded' };
const PAGE_TASKS = ['CREATE_CONTENT', 'MANAGE', 'MODERATE'];
const request = (url: URL | string, init: RequestInit = {}) =>
  fetch(url, { ...init, signal: AbortSignal.timeout(15_000), cache: 'no-store' });
const withParams = (base: string, params: Record<string, string>) => {
  const url = new URL(base);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  return url;
};

/** Reads a provider's JSON answer; a refusal is logged by status only and gives null. */
async function readOk<T>(response: Response, what: string): Promise<T | null> {
  if (!response.ok) {
    logger.error(`${what} failed with status`, undefined, { status: response.status });
    return null;
  }
  return readProviderJson<T>(response, what);
}

function exchangeCode(provider: Provider, config: Config, code: string, codeVerifier = '') {
  if (provider === 'x') {
    const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: config.redirectUri, code_verifier: codeVerifier });
    const headers: Record<string, string> = { ...FORM };
    if (config.clientSecret) headers.Authorization = `Basic ${Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64')}`;
    else body.set('client_id', config.clientId);
    return request(config.tokenEndpoint, { method: 'POST', headers, body });
  }
  const params = {
    client_id: config.clientId,
    client_secret: config.clientSecret || '',
    redirect_uri: config.redirectUri,
    code,
    grant_type: 'authorization_code',
  };
  if (provider === 'threads') return request(config.tokenEndpoint, { method: 'POST', headers: FORM, body: new URLSearchParams(params) });
  return request(withParams(config.tokenEndpoint, params));
}

/** Facebook and Threads first give a short-lived token; trade it for a long-lived one. */
async function longLivedToken(provider: Provider, config: Config, token: string) {
  const url = provider === 'facebook'
    ? withParams(config.tokenEndpoint, { grant_type: 'fb_exchange_token', client_id: config.clientId, client_secret: config.clientSecret!, fb_exchange_token: token })
    : withParams('https://graph.threads.net/access_token', { grant_type: 'th_exchange_token', client_secret: config.clientSecret!, access_token: token });
  const exchanged = await readOk<TokenResponse>(await request(url), `${provider} long-lived token exchange`);
  if (!exchanged) return null;
  if (typeof exchanged.access_token !== 'string' || !exchanged.access_token) {
    throw new Error(`${provider} long-lived token exchange returned no access token.`);
  }
  return { accessToken: exchanged.access_token, expiresIn: typeof exchanged.expires_in === 'number' ? exchanged.expires_in : undefined };
}

/** The X or Threads profile the token belongs to. */
async function profileOf(provider: 'x' | 'threads', token: string) {
  if (provider === 'x') {
    const response = await request('https://api.x.com/2/users/me?user.fields=name,username', { headers: { Authorization: `Bearer ${token}` } });
    const body = await readOk<{ data?: Profile }>(response, 'X profile lookup');
    if (!body) return null;
    if (typeof body.data?.id !== 'string') throw new Error('X profile response has no user ID.');
    const { id, username, name } = body.data;
    return { externalId: id, displayName: typeof username === 'string' ? `@${username}` : String(name || 'X account') };
  }
  const url = withParams(`https://graph.threads.net/${getGraphVersion('threads')}/me`, { fields: 'id,username', access_token: token });
  const profile = await readOk<Profile>(await request(url), 'Threads profile lookup');
  if (!profile) return null;
  if (typeof profile.id !== 'string') throw new Error('Threads profile response has no user ID.');
  return { externalId: profile.id, displayName: typeof profile.username === 'string' ? `@${profile.username}` : 'Threads profile' };
}

/** The Facebook Pages the user may post to; a personal profile cannot be posted to through the API. */
async function facebookPages(token: string) {
  const url = withParams(`https://graph.facebook.com/${getGraphVersion('facebook')}/me/accounts`, { fields: 'id,name,access_token,tasks', access_token: token });
  const pages = await readOk<{ data?: Page[] }>(await request(url), 'Facebook Page lookup');
  if (!pages) return null;
  return (pages.data ?? []).filter((page): page is { id: string; name: string; access_token: string; tasks: unknown[] } =>
    typeof page.id === 'string' && typeof page.name === 'string' && typeof page.access_token === 'string' &&
    Array.isArray(page.tasks) && page.tasks.some((task) => PAGE_TASKS.includes(String(task))));
}

async function saveAccount(userId: string, provider: string, accountType: string, account: {
  externalId: string; displayName: string; accessToken: string; refreshToken?: string | null; expiresAt: Date | null;
}) {
  const fields = {
    displayName: account.displayName,
    accessTokenEncrypted: encryptAccessToken(account.accessToken),
    ...(account.refreshToken !== undefined && {
      refreshTokenEncrypted: account.refreshToken ? encryptAccessToken(account.refreshToken) : null,
    }),
    expiresAt: account.expiresAt,
  };
  await db.socialAccount.upsert({
    where: { userId_provider_externalId: { userId, provider, externalId: account.externalId } },
    create: { userId, provider, accountType, externalId: account.externalId, ...fields },
    update: fields,
  });
}

export async function completeConnection(
  provider: Provider, config: Config, code: string, codeVerifier: string | undefined, userId: string,
): Promise<ConnectResult> {
  const token = await readOk<TokenResponse>(await exchangeCode(provider, config, code, codeVerifier), `${provider} token exchange`);
  if (!token) return 'connection_failed';
  if (typeof token.access_token !== 'string' || !token.access_token) {
    throw new Error(`${provider} token response did not include an access token.`);
  }
  let accessToken = token.access_token;
  let expiresIn = typeof token.expires_in === 'number' ? token.expires_in : 0;
  if ((provider === 'facebook' || provider === 'threads') && config.clientSecret) {
    const longLived = await longLivedToken(provider, config, accessToken);
    if (!longLived) return 'connection_failed';
    accessToken = longLived.accessToken;
    expiresIn = longLived.expiresIn ?? expiresIn;
  }
  const expiresAt = expiresIn > 0 ? new Date(Date.now() + expiresIn * 1000) : null;

  if (provider === 'facebook') {
    const pages = await facebookPages(accessToken);
    if (!pages) return 'connection_failed';
    if (!pages.length) return 'no_eligible_accounts';
    for (const page of pages) {
      await saveAccount(userId, 'FACEBOOK', 'PAGE', { externalId: page.id, displayName: page.name, accessToken: page.access_token, expiresAt });
    }
    return 'connected';
  }

  const profile = await profileOf(provider, accessToken);
  if (!profile) return 'connection_failed';
  const refreshToken = typeof token.refresh_token === 'string' ? token.refresh_token : null;
  await saveAccount(userId, provider.toUpperCase(), provider === 'x' ? 'USER' : 'PROFILE', { ...profile, accessToken, refreshToken, expiresAt });
  return 'connected';
}
