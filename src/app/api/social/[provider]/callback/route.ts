import { timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { checkSession } from '@/lib/session-user';
import { db } from '@/lib/db';
import {
  assertTokenEncryptionConfigured,
  encryptAccessToken,
  LinkedInConfigurationError,
} from '@/lib/linkedin';
import {
  getGraphVersion,
  getSocialProviderConfig,
  parseSocialProvider,
  readProviderJson,
} from '@/lib/social';
import { withRequestContext } from '@/lib/request-context';
import { logger } from '@/lib/logger';

interface TokenResponse {
  access_token?: unknown;
  refresh_token?: unknown;
  expires_in?: unknown;
  user_id?: unknown;
}

interface ProfileResponse {
  id?: unknown;
  name?: unknown;
  username?: unknown;
}

interface FacebookPagesResponse {
  data?: Array<{
    id?: unknown;
    name?: unknown;
    access_token?: unknown;
    tasks?: unknown;
  }>;
}

async function tokenRequest(
  provider: 'facebook' | 'x' | 'threads',
  code: string,
  state: { codeVerifier?: string }
) {
  const config = getSocialProviderConfig(provider);
  if (provider === 'x') {
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: config.redirectUri,
      code_verifier: state.codeVerifier || '',
    });
    const headers = new Headers({ 'Content-Type': 'application/x-www-form-urlencoded' });
    if (config.clientSecret) {
      headers.set(
        'Authorization',
        `Basic ${Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64')}`
      );
    } else {
      body.set('client_id', config.clientId);
    }
    return fetch(config.tokenEndpoint, {
      method: 'POST',
      headers,
      body,
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    });
  }

  if (provider === 'threads') {
    const body = new URLSearchParams({
      client_id: config.clientId,
      client_secret: config.clientSecret || '',
      grant_type: 'authorization_code',
      redirect_uri: config.redirectUri,
      code,
    });
    return fetch(config.tokenEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    });
  }

  const endpoint = new URL(config.tokenEndpoint);
  endpoint.searchParams.set('client_id', config.clientId);
  endpoint.searchParams.set('client_secret', config.clientSecret || '');
  endpoint.searchParams.set('redirect_uri', config.redirectUri);
  endpoint.searchParams.set('code', code);
  endpoint.searchParams.set('grant_type', 'authorization_code');
  return fetch(endpoint, { signal: AbortSignal.timeout(15_000), cache: 'no-store' });
}

function redirectResult(appUrl: string, provider: string, result: string) {
  const destination = new URL('/', appUrl);
  destination.searchParams.set('social', `${provider}:${result}`);
  const response = NextResponse.redirect(destination);
  response.cookies.set(`social_oauth_state_${provider}`, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: `/api/social/${provider}/callback`,
    maxAge: 0,
  });
  return response;
}

async function handleGET(
  request: Request,
  { params }: { params: Promise<{ provider: string }> }
) {
  const { provider: providerValue } = await params;
  const provider = parseSocialProvider(providerValue);
  if (!provider || provider === 'linkedin') {
    return NextResponse.json({ error: 'Unsupported social provider callback.' }, { status: 404 });
  }

  let config: ReturnType<typeof getSocialProviderConfig>;
  try {
    assertTokenEncryptionConfigured();
    config = getSocialProviderConfig(provider);
  } catch (error) {
    if (error instanceof LinkedInConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    logger.error(`Could not configure ${provider} callback`, error);
    return NextResponse.json({ error: 'Social account authorization is unavailable.' }, { status: 500 });
  }

  let state: { state?: string; userId?: string; codeVerifier?: string };
  try {
    const rawState = (await cookies()).get(`social_oauth_state_${provider}`)?.value;
    if (!rawState) return redirectResult(process.env.APP_URL!, provider, 'invalid_state');
    state = JSON.parse(rawState);
  } catch {
    return redirectResult(process.env.APP_URL!, provider, 'invalid_state');
  }

  const callbackUrl = new URL(request.url);
  const returnedState = callbackUrl.searchParams.get('state');
  if (
    !returnedState ||
    !state.state ||
    Buffer.byteLength(returnedState) !== Buffer.byteLength(state.state) ||
    !timingSafeEqual(Buffer.from(returnedState), Buffer.from(state.state))
  ) {
    return redirectResult(process.env.APP_URL!, provider, 'invalid_state');
  }

  const session = await checkSession();
  if (!session.ok) return redirectResult(process.env.APP_URL!, provider, 'unavailable');
  const currentUser = session.user;
  if (!currentUser) return redirectResult(process.env.APP_URL!, provider, 'auth_required');
  if (currentUser.id !== state.userId) {
    return redirectResult(process.env.APP_URL!, provider, 'invalid_state');
  }
  if (callbackUrl.searchParams.has('error')) {
    return redirectResult(process.env.APP_URL!, provider, 'access_denied');
  }
  const code = callbackUrl.searchParams.get('code');
  if (!code) return redirectResult(process.env.APP_URL!, provider, 'connection_failed');

  try {
    const tokenResponse = await tokenRequest(provider, code, state);
    if (!tokenResponse.ok) {
      logger.error(`${provider} token exchange failed with status`, undefined, { status: tokenResponse.status });
      return redirectResult(process.env.APP_URL!, provider, 'connection_failed');
    }
    const token = await readProviderJson<TokenResponse>(tokenResponse, provider);
    if (typeof token.access_token !== 'string' || !token.access_token) {
      throw new Error(`${provider} token response did not include an access token.`);
    }
    let accessToken = token.access_token;
    let expiresIn = typeof token.expires_in === 'number' ? token.expires_in : 0;
    if ((provider === 'facebook' || provider === 'threads') && config.clientSecret) {
      const exchangeUrl = provider === 'facebook'
        ? new URL(config.tokenEndpoint)
        : new URL('https://graph.threads.net/access_token');
      exchangeUrl.searchParams.set(
        'grant_type',
        provider === 'facebook' ? 'fb_exchange_token' : 'th_exchange_token'
      );
      if (provider === 'facebook') {
        exchangeUrl.searchParams.set('client_id', config.clientId);
      }
      exchangeUrl.searchParams.set('client_secret', config.clientSecret);
      exchangeUrl.searchParams.set(
        provider === 'facebook' ? 'fb_exchange_token' : 'access_token',
        accessToken
      );
      const exchangeResponse = await fetch(exchangeUrl, {
        signal: AbortSignal.timeout(15_000),
        cache: 'no-store',
      });
      if (!exchangeResponse.ok) {
        logger.error(`${provider} long-lived token exchange failed with status`, undefined, { status: exchangeResponse.status });
        return redirectResult(process.env.APP_URL!, provider, 'connection_failed');
      }
      const exchanged = await readProviderJson<TokenResponse>(exchangeResponse, `${provider} token exchange`);
      if (typeof exchanged.access_token !== 'string' || !exchanged.access_token) {
        throw new Error(`${provider} long-lived token exchange returned no access token.`);
      }
      accessToken = exchanged.access_token;
      if (typeof exchanged.expires_in === 'number') expiresIn = exchanged.expires_in;
    }
    const expiresAt = expiresIn > 0 ? new Date(Date.now() + expiresIn * 1000) : null;
    const refreshToken = typeof token.refresh_token === 'string' ? token.refresh_token : null;

    if (provider === 'facebook') {
      const graphVersion = getGraphVersion('facebook');
      const pagesUrl = new URL(`https://graph.facebook.com/${graphVersion}/me/accounts`);
      pagesUrl.searchParams.set('fields', 'id,name,access_token,tasks');
      pagesUrl.searchParams.set('access_token', accessToken);
      const pagesResponse = await fetch(pagesUrl, {
        signal: AbortSignal.timeout(15_000),
        cache: 'no-store',
      });
      if (!pagesResponse.ok) {
        logger.error('Facebook Page lookup failed with status', undefined, { status: pagesResponse.status });
        return redirectResult(process.env.APP_URL!, provider, 'connection_failed');
      }
      const pages = await readProviderJson<FacebookPagesResponse>(pagesResponse, 'Facebook Pages API');
      const eligiblePages = (pages.data ?? []).filter((page) =>
        typeof page.id === 'string' &&
        typeof page.name === 'string' &&
        typeof page.access_token === 'string' &&
        Array.isArray(page.tasks) &&
        page.tasks.some((task) => ['CREATE_CONTENT', 'MANAGE', 'MODERATE'].includes(String(task)))
      );
      if (!eligiblePages.length) {
        return redirectResult(process.env.APP_URL!, provider, 'no_eligible_accounts');
      }
      for (const page of eligiblePages) {
        await db.socialAccount.upsert({
          where: {
            userId_provider_externalId: {
              userId: currentUser.id,
              provider: 'FACEBOOK',
              externalId: page.id as string,
            },
          },
          create: {
            userId: currentUser.id,
            provider: 'FACEBOOK',
            accountType: 'PAGE',
            externalId: page.id as string,
            displayName: page.name as string,
            accessTokenEncrypted: encryptAccessToken(page.access_token as string),
            expiresAt,
          },
          update: {
            displayName: page.name as string,
            accessTokenEncrypted: encryptAccessToken(page.access_token as string),
            expiresAt,
          },
        });
      }
    } else {
      let externalId: string;
      let displayName: string;
      if (provider === 'x') {
        const profileResponse = await fetch('https://api.x.com/2/users/me?user.fields=name,username', {
          headers: { Authorization: `Bearer ${token.access_token}` },
          signal: AbortSignal.timeout(15_000),
          cache: 'no-store',
        });
        if (!profileResponse.ok) {
          logger.error('X profile lookup failed with status', undefined, { status: profileResponse.status });
          return redirectResult(process.env.APP_URL!, provider, 'connection_failed');
        }
        const profileData = await readProviderJson<{ data?: ProfileResponse }>(profileResponse, 'X profile API');
        if (typeof profileData.data?.id !== 'string') throw new Error('X profile response has no user ID.');
        externalId = profileData.data.id;
        displayName = typeof profileData.data.username === 'string'
          ? `@${profileData.data.username}`
          : String(profileData.data.name || 'X account');
      } else {
        const profileUrl = new URL(`https://graph.threads.net/${getGraphVersion('threads')}/me`);
        profileUrl.searchParams.set('fields', 'id,username');
        profileUrl.searchParams.set('access_token', accessToken);
        const profileResponse = await fetch(profileUrl, {
          signal: AbortSignal.timeout(15_000),
          cache: 'no-store',
        });
        if (!profileResponse.ok) {
          logger.error('Threads profile lookup failed with status', undefined, { status: profileResponse.status });
          return redirectResult(process.env.APP_URL!, provider, 'connection_failed');
        }
        const profile = await readProviderJson<ProfileResponse>(profileResponse, 'Threads profile API');
        if (typeof profile.id !== 'string') throw new Error('Threads profile response has no user ID.');
        externalId = profile.id;
        displayName = typeof profile.username === 'string' ? `@${profile.username}` : 'Threads profile';
      }

      const providerKey = provider.toUpperCase();
      await db.socialAccount.upsert({
        where: {
          userId_provider_externalId: {
            userId: currentUser.id,
            provider: providerKey,
            externalId,
          },
        },
        create: {
          userId: currentUser.id,
          provider: providerKey,
          accountType: provider === 'x' ? 'USER' : 'PROFILE',
          externalId,
          displayName,
          accessTokenEncrypted: encryptAccessToken(accessToken),
          refreshTokenEncrypted: refreshToken ? encryptAccessToken(refreshToken) : null,
          expiresAt,
        },
        update: {
          displayName,
          accessTokenEncrypted: encryptAccessToken(accessToken),
          refreshTokenEncrypted: refreshToken ? encryptAccessToken(refreshToken) : null,
          expiresAt,
        },
      });
    }
    return redirectResult(process.env.APP_URL!, provider, 'connected');
  } catch (error) {
    logger.error(`Error completing ${provider} authorization`, error);
    return redirectResult(process.env.APP_URL!, provider, 'connection_failed');
  }
}

export const GET = withRequestContext(handleGET);
