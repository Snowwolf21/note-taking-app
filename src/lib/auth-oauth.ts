import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { hashPassword, createAuthSession } from '@/lib/auth';
import { sendPasswordChangedEmail } from '@/lib/email';
import {
  TOKEN_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  ACCESS_TOKEN_MAX_AGE_SECONDS,
  REFRESH_TOKEN_MAX_AGE_SECONDS,
} from '@/lib/session-constants';
import { logger } from './logger';

export const AUTH_OAUTH_PROVIDERS = ['google', 'linkedin'] as const;
export type AuthOAuthProvider = (typeof AUTH_OAUTH_PROVIDERS)[number];

export function isAuthOAuthProvider(value: string): value is AuthOAuthProvider {
  return AUTH_OAUTH_PROVIDERS.some((provider) => provider === value);
}

const OAUTH_STATE_TTL_SECONDS = 10 * 60;
const STATE_COOKIE_PREFIX = 'auth_oauth_state_';

interface OAuthProviderConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  userInfoEndpoint: string;
  scopes: string[];
}

interface OAuthState {
  state: string;
  codeVerifier?: string;
}

interface OAuthTokenResponse {
  access_token?: unknown;
  token_type?: unknown;
}

interface OAuthProfile {
  sub?: unknown;
  email?: unknown;
  email_verified?: unknown;
  name?: unknown;
}

export class OAuthConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OAuthConfigurationError';
  }
}

function getAppUrl(): URL {
  const value = process.env.APP_URL;
  if (!value) throw new OAuthConfigurationError('Set APP_URL to enable social sign-in.');
  let appUrl: URL;
  try {
    appUrl = new URL(value);
  } catch {
    throw new OAuthConfigurationError('APP_URL must be a valid absolute URL.');
  }
  if (
    appUrl.pathname !== '/' ||
    appUrl.search ||
    appUrl.hash ||
    appUrl.username ||
    appUrl.password ||
    (process.env.NODE_ENV === 'production' && appUrl.protocol !== 'https:')
  ) {
    throw new OAuthConfigurationError('APP_URL must be a canonical HTTPS origin in production.');
  }
  return appUrl;
}

export function getAuthOAuthConfig(provider: AuthOAuthProvider): OAuthProviderConfig {
  const appUrl = getAppUrl();
  const config = provider === 'google'
    ? {
      clientId: process.env.GOOGLE_CLIENT_ID || '',
      clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
      redirectUri: new URL('/api/auth/oauth/google/callback', appUrl).toString(),
      authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenEndpoint: 'https://oauth2.googleapis.com/token',
      userInfoEndpoint: 'https://openidconnect.googleapis.com/v1/userinfo',
      scopes: ['openid', 'email', 'profile'],
    }
    : {
      clientId: process.env.LINKEDIN_CLIENT_ID || '',
      clientSecret: process.env.LINKEDIN_CLIENT_SECRET || '',
      redirectUri: new URL('/api/auth/oauth/linkedin/callback', appUrl).toString(),
      authorizationEndpoint: 'https://www.linkedin.com/oauth/v2/authorization',
      tokenEndpoint: 'https://www.linkedin.com/oauth/v2/accessToken',
      userInfoEndpoint: 'https://api.linkedin.com/v2/userinfo',
      scopes: ['openid', 'profile', 'email'],
    };

  if (!config.clientId || !config.clientSecret) {
    throw new OAuthConfigurationError(`${provider} sign-in is not configured.`);
  }
  return config;
}

export function getConfiguredAuthOAuthProviders(): AuthOAuthProvider[] {
  return AUTH_OAUTH_PROVIDERS.filter((provider) => {
    try {
      getAuthOAuthConfig(provider);
      return true;
    } catch (error) {
      if (error instanceof OAuthConfigurationError) return false;
      throw error;
    }
  });
}

export async function startAuthOAuth(provider: AuthOAuthProvider): Promise<NextResponse> {
  const config = getAuthOAuthConfig(provider);
  const state: OAuthState = {
    state: randomBytes(32).toString('base64url'),
    ...(provider === 'google' ? { codeVerifier: randomBytes(32).toString('base64url') } : {}),
  };
  const authorizeUrl = new URL(config.authorizationEndpoint);
  authorizeUrl.searchParams.set('client_id', config.clientId);
  authorizeUrl.searchParams.set('redirect_uri', config.redirectUri);
  authorizeUrl.searchParams.set('response_type', 'code');
  authorizeUrl.searchParams.set('scope', config.scopes.join(' '));
  authorizeUrl.searchParams.set('state', state.state);
  if (state.codeVerifier) {
    const challenge = createHash('sha256').update(state.codeVerifier).digest('base64url');
    authorizeUrl.searchParams.set('code_challenge', challenge);
    authorizeUrl.searchParams.set('code_challenge_method', 'S256');
  }
  if (provider === 'google') authorizeUrl.searchParams.set('prompt', 'select_account');

  const response = NextResponse.redirect(authorizeUrl);
  response.cookies.set(`${STATE_COOKIE_PREFIX}${provider}`, JSON.stringify(state), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: `/api/auth/oauth/${provider}/callback`,
    maxAge: OAUTH_STATE_TTL_SECONDS,
  });
  return response;
}

function isValidState(returnedState: string, expectedState: string): boolean {
  const returned = Buffer.from(returnedState);
  const expected = Buffer.from(expectedState);
  return returned.length === expected.length && timingSafeEqual(returned, expected);
}

async function parseJson<T>(response: Response, step: string): Promise<T> {
  let data: unknown;
  try {
    data = await response.json();
  } catch (error) {
    throw new Error(`${step} returned invalid JSON.`, { cause: error });
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error(`${step} returned an invalid response.`);
  }
  return data as T;
}

function redirectToApp(provider: AuthOAuthProvider, result: string): NextResponse {
  const appUrl = getAppUrl();
  const target = new URL('/', appUrl);
  if (result !== 'success') target.searchParams.set('auth_error', `${provider}:${result}`);
  const response = NextResponse.redirect(target);
  response.cookies.set(`${STATE_COOKIE_PREFIX}${provider}`, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: `/api/auth/oauth/${provider}/callback`,
    maxAge: 0,
  });
  response.headers.set('Cache-Control', 'no-store');
  return response;
}

export function redirectAuthOAuthError(
  provider: AuthOAuthProvider,
  result: string,
): NextResponse {
  return redirectToApp(provider, result);
}

export async function completeAuthOAuth(
  provider: AuthOAuthProvider,
  request: Request,
): Promise<NextResponse> {
  const config = getAuthOAuthConfig(provider);
  const callback = new URL(request.url);
  const cookieStore = await cookies();
  const rawState = cookieStore.get(`${STATE_COOKIE_PREFIX}${provider}`)?.value;
  let state: OAuthState;
  try {
    if (!rawState) return redirectToApp(provider, 'invalid_state');
    state = JSON.parse(rawState) as OAuthState;
  } catch {
    return redirectToApp(provider, 'invalid_state');
  }

  const returnedState = callback.searchParams.get('state');
  if (
    !returnedState ||
    typeof state.state !== 'string' ||
    !isValidState(returnedState, state.state) ||
    (provider === 'google' && typeof state.codeVerifier !== 'string')
  ) {
    return redirectToApp(provider, 'invalid_state');
  }
  if (callback.searchParams.has('error')) return redirectToApp(provider, 'access_denied');

  const code = callback.searchParams.get('code');
  if (!code) return redirectToApp(provider, 'connection_failed');

  const tokenResponse = await fetch(config.tokenEndpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: config.redirectUri,
      client_id: config.clientId,
      client_secret: config.clientSecret,
      ...(state.codeVerifier ? { code_verifier: state.codeVerifier } : {}),
    }),
    signal: AbortSignal.timeout(15_000),
    cache: 'no-store',
  });
  if (!tokenResponse.ok) {
    logger.error(`${provider} sign-in token exchange failed with status`, undefined, { status: tokenResponse.status });
    return redirectToApp(provider, 'connection_failed');
  }
  const token = await parseJson<OAuthTokenResponse>(tokenResponse, `${provider} token exchange`);
  if (typeof token.access_token !== 'string' || !token.access_token) {
    throw new Error(`${provider} token response did not include an access token.`);
  }

  const profileResponse = await fetch(config.userInfoEndpoint, {
    headers: { Authorization: `Bearer ${token.access_token}` },
    signal: AbortSignal.timeout(15_000),
    cache: 'no-store',
  });
  if (!profileResponse.ok) {
    logger.error(`${provider} sign-in profile lookup failed with status`, undefined, { status: profileResponse.status });
    return redirectToApp(provider, 'connection_failed');
  }
  const profile = await parseJson<OAuthProfile>(profileResponse, `${provider} profile lookup`);
  if (typeof profile.sub !== 'string' || !profile.sub) {
    throw new Error(`${provider} profile response did not include a stable subject identifier.`);
  }
  const subject = profile.sub;
  if (
    typeof profile.email !== 'string' ||
    profile.email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(profile.email.trim())
  ) {
    return redirectToApp(provider, 'email_missing');
  }
  if (profile.email_verified !== true) return redirectToApp(provider, 'email_unverified');

  const authenticatedUser = await signInWithProviderIdentity({
    provider,
    subject,
    email: profile.email,
    name: typeof profile.name === 'string' ? profile.name : null,
  });

  const { accessToken, refreshToken } = await createAuthSession({
    userId: authenticatedUser.id,
    email: authenticatedUser.email,
  });
  const response = redirectToApp(provider, 'success');
  response.cookies.set(TOKEN_COOKIE_NAME, accessToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: ACCESS_TOKEN_MAX_AGE_SECONDS,
  });
  response.cookies.set(REFRESH_COOKIE_NAME, refreshToken, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: REFRESH_TOKEN_MAX_AGE_SECONDS,
  });
  response.headers.set('Cache-Control', 'no-store');
  return response;
}

interface ProviderIdentity {
  provider: AuthOAuthProvider;
  subject: string;
  /** An address the provider has verified. */
  email: string;
  name?: string | null;
}

const randomPasswordHash = () => hashPassword(randomBytes(48).toString('base64url'));

/**
 * Finds or creates the account for a provider sign-in.
 *
 * An existing account with the same email is linked. When its email was never verified, whoever registered
 * it may not own the address, so the provider's verified owner takes it over: the password is replaced, every
 * session and outstanding code is revoked, and the address is notified.
 */
export async function signInWithProviderIdentity(identity: ProviderIdentity) {
  const provider = identity.provider.toUpperCase();
  const email = identity.email.trim().toLowerCase();
  const name = identity.name?.trim().slice(0, 100) || null;
  const existingIdentity = await db.oAuthIdentity.findUnique({
    where: { provider_subject: { provider, subject: identity.subject } },
    include: { user: true },
  });
  if (existingIdentity) return existingIdentity.user;

  const existingUser = await db.user.findUnique({ where: { email } });
  const takeOver = Boolean(existingUser && !existingUser.emailVerifiedAt);
  const now = new Date();
  const replacementHash = takeOver ? await randomPasswordHash() : null;

  const user = await db.$transaction(async (tx) => {
    let account = existingUser;
    if (!account) {
      account = await tx.user.create({ data: { email, name, passwordHash: await randomPasswordHash(), emailVerifiedAt: now } });
    } else if (replacementHash) {
      const userId = account.id;
      await tx.authSession.deleteMany({ where: { userId } });
      await tx.usedRefreshToken.deleteMany({ where: { userId } });
      await tx.passwordResetToken.deleteMany({ where: { OR: [{ userId }, { email }] } });
      await tx.emailVerificationCode.deleteMany({ where: { userId } });
      account = await tx.user.update({ where: { id: userId }, data: { passwordHash: replacementHash, emailVerifiedAt: now } });
    }
    await tx.oAuthIdentity.create({ data: { provider, subject: identity.subject, userId: account.id } });
    return account;
  });

  if (takeOver) {
    await sendPasswordChangedEmail(email, { reason: 'replaced-by-sign-in', at: now, provider: identity.provider })
      .catch((error) => logger.error('Password change notice failed', error));
  }
  return user;
}
