import { timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { checkSession } from '@/lib/session-user';
import { db } from '@/lib/db';
import {
  encryptAccessToken,
  getLinkedInConfig,
  LINKEDIN_CALLBACK_PATH as CALLBACK_PATH,
  LINKEDIN_STATE_COOKIE as STATE_COOKIE,
  LinkedInConfigurationError,
} from '@/lib/linkedin';
import { withRequestContext } from '@/lib/request-context';
import { logger } from '@/lib/logger';

interface TokenResponse {
  access_token?: unknown;
  expires_in?: unknown;
}

interface ProfileResponse {
  sub?: unknown;
  name?: unknown;
}

function clearStateCookie(response: NextResponse): NextResponse {
  response.cookies.set(STATE_COOKIE, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: CALLBACK_PATH,
    maxAge: 0,
  });
  return response;
}

function redirectToApp(config: ReturnType<typeof getLinkedInConfig>, result: string): NextResponse {
  const destination = new URL('/', config.appUrl);
  destination.searchParams.set('social', `linkedin:${result}`);
  return clearStateCookie(NextResponse.redirect(destination));
}

async function parseProviderJson<T>(response: Response, providerStep: string): Promise<T> {
  let value: unknown;
  try {
    value = await response.json();
  } catch (error) {
    throw new Error(`LinkedIn returned invalid JSON during ${providerStep}.`, { cause: error });
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`LinkedIn returned an invalid response during ${providerStep}.`);
  }
  return value as T;
}

async function handleGET(request: Request) {
  let config: ReturnType<typeof getLinkedInConfig>;
  try {
    config = getLinkedInConfig();
  } catch (error) {
    if (error instanceof LinkedInConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    logger.error('Error configuring LinkedIn OAuth callback', error);
    return NextResponse.json({ error: 'LinkedIn authorization is unavailable.' }, { status: 500 });
  }

  const state = new URL(request.url).searchParams.get('state');
  const cookieState = (await cookies()).get(STATE_COOKIE)?.value;
  const [expectedState, expectedUserId] = cookieState?.split(':') ?? [];
  if (
    !state ||
    !expectedState ||
    !expectedUserId ||
    Buffer.byteLength(state) !== Buffer.byteLength(expectedState) ||
    !timingSafeEqual(Buffer.from(state), Buffer.from(expectedState))
  ) {
    return redirectToApp(config, 'invalid_state');
  }

  const session = await checkSession();
  if (!session.ok) return redirectToApp(config, 'unavailable');
  const currentUser = session.user;
  if (!currentUser) {
    return redirectToApp(config, 'auth_required');
  }
  if (currentUser.id !== expectedUserId) {
    return redirectToApp(config, 'invalid_state');
  }

  const callbackUrl = new URL(request.url);
  const providerError = callbackUrl.searchParams.get('error');
  if (providerError) {
    return redirectToApp(config, 'access_denied');
  }

  const code = callbackUrl.searchParams.get('code');
  if (!code) {
    return redirectToApp(config, 'connection_failed');
  }

  try {
    const tokenResponse = await fetch('https://www.linkedin.com/oauth/v2/accessToken', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        redirect_uri: config.redirectUri,
        client_id: config.clientId,
        client_secret: config.clientSecret,
      }),
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    });
    if (!tokenResponse.ok) {
      logger.error('LinkedIn token exchange failed with status', undefined, { status: tokenResponse.status });
      return redirectToApp(config, 'connection_failed');
    }

    const token = await parseProviderJson<TokenResponse>(tokenResponse, 'token exchange');
    if (
      typeof token.access_token !== 'string' ||
      !token.access_token ||
      typeof token.expires_in !== 'number' ||
      !Number.isFinite(token.expires_in) ||
      token.expires_in <= 0
    ) {
      throw new Error('LinkedIn token response is missing a valid access token or expiry.');
    }

    const profileResponse = await fetch('https://api.linkedin.com/v2/userinfo', {
      headers: { Authorization: `Bearer ${token.access_token}` },
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    });
    if (!profileResponse.ok) {
      logger.error('LinkedIn profile lookup failed with status', undefined, { status: profileResponse.status });
      return redirectToApp(config, 'connection_failed');
    }

    const profile = await parseProviderJson<ProfileResponse>(profileResponse, 'profile lookup');
    if (typeof profile.sub !== 'string' || !profile.sub) {
      throw new Error('LinkedIn profile response is missing its member identifier.');
    }

    const existingConnection = await db.socialAccount.findFirst({
      where: {
        provider: 'LINKEDIN',
        externalId: profile.sub,
        userId: { not: currentUser.id },
      },
      select: { id: true },
    });
    if (existingConnection) {
      return redirectToApp(config, 'account_in_use');
    }

    const expiresAt = new Date(Date.now() + token.expires_in * 1000);
    const displayName = typeof profile.name === 'string' && profile.name.trim()
      ? profile.name.trim()
      : 'LinkedIn member';

    await db.socialAccount.upsert({
      where: {
        userId_provider_externalId: {
          userId: currentUser.id,
          provider: 'LINKEDIN',
          externalId: profile.sub,
        },
      },
      create: {
        userId: currentUser.id,
        provider: 'LINKEDIN',
        accountType: 'MEMBER',
        externalId: profile.sub,
        displayName,
        accessTokenEncrypted: encryptAccessToken(token.access_token),
        expiresAt,
      },
      update: {
        displayName,
        accessTokenEncrypted: encryptAccessToken(token.access_token),
        expiresAt,
      },
    });

    await db.linkedInConnection.deleteMany({ where: { userId: currentUser.id } });
    return redirectToApp(config, 'connected');
  } catch (error) {
    logger.error('Error completing LinkedIn OAuth', error);
    return redirectToApp(config, 'connection_failed');
  }
}

export const GET = withRequestContext(handleGET);
