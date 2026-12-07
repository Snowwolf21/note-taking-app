import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { createAuthSession } from '@/lib/auth';
import {
  TOKEN_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  ACCESS_TOKEN_MAX_AGE_SECONDS,
  REFRESH_TOKEN_MAX_AGE_SECONDS,
} from '@/lib/session-constants';
import { getAppUrl, getAuthOAuthConfig, type AuthOAuthProvider } from './auth-oauth-config';
import { signInWithProviderIdentity } from './auth-oauth-identity';
import { logger } from './logger';

/** Sign-in with Google or LinkedIn (OpenID Connect): the redirect out, and the callback back in. */
export * from './auth-oauth-config';
export { signInWithProviderIdentity } from './auth-oauth-identity';

const OAUTH_STATE_TTL_SECONDS = 10 * 60;
const STATE_COOKIE_PREFIX = 'auth_oauth_state_';

interface OAuthState {
  state: string;
  codeVerifier?: string;
}

const cookieOptions = (path: string, maxAge: number) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path,
  maxAge,
});
const stateCookiePath = (provider: AuthOAuthProvider) => `/api/auth/oauth/${provider}/callback`;
const sendToProvider = (url: string, init: RequestInit = {}) =>
  fetch(url, { ...init, signal: AbortSignal.timeout(15_000), cache: 'no-store' });

export async function startAuthOAuth(provider: AuthOAuthProvider): Promise<NextResponse> {
  const config = getAuthOAuthConfig(provider);
  const state: OAuthState = {
    state: randomBytes(32).toString('base64url'),
    ...(provider === 'google' ? { codeVerifier: randomBytes(32).toString('base64url') } : {}),
  };
  const authorizeUrl = new URL(config.authorizationEndpoint);
  const params = authorizeUrl.searchParams;
  params.set('client_id', config.clientId);
  params.set('redirect_uri', config.redirectUri);
  params.set('response_type', 'code');
  params.set('scope', config.scopes.join(' '));
  params.set('state', state.state);
  if (state.codeVerifier) {
    params.set('code_challenge', createHash('sha256').update(state.codeVerifier).digest('base64url'));
    params.set('code_challenge_method', 'S256');
  }
  if (provider === 'google') params.set('prompt', 'select_account');

  const response = NextResponse.redirect(authorizeUrl);
  response.cookies.set(`${STATE_COOKIE_PREFIX}${provider}`, JSON.stringify(state), cookieOptions(stateCookiePath(provider), OAUTH_STATE_TTL_SECONDS));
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
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error(`${step} returned an invalid response.`);
  return data as T;
}

/** Back to the app, with `?auth_error=` unless it worked, and the one-time state cookie gone. */
export function redirectAuthOAuthError(provider: AuthOAuthProvider, result: string): NextResponse {
  const target = new URL('/', getAppUrl());
  if (result !== 'success') target.searchParams.set('auth_error', `${provider}:${result}`);
  const response = NextResponse.redirect(target);
  response.cookies.set(`${STATE_COOKIE_PREFIX}${provider}`, '', cookieOptions(stateCookiePath(provider), 0));
  response.headers.set('Cache-Control', 'no-store');
  return response;
}
const redirectToApp = redirectAuthOAuthError;

async function readState(provider: AuthOAuthProvider): Promise<OAuthState | null> {
  const rawState = (await cookies()).get(`${STATE_COOKIE_PREFIX}${provider}`)?.value;
  try {
    return rawState ? JSON.parse(rawState) as OAuthState : null;
  } catch {
    return null;
  }
}

export async function completeAuthOAuth(provider: AuthOAuthProvider, request: Request): Promise<NextResponse> {
  const config = getAuthOAuthConfig(provider);
  const callback = new URL(request.url);
  const state = await readState(provider);
  const returnedState = callback.searchParams.get('state');
  if (
    !state || !returnedState || typeof state.state !== 'string' || !isValidState(returnedState, state.state) ||
    (provider === 'google' && typeof state.codeVerifier !== 'string')
  ) {
    return redirectToApp(provider, 'invalid_state');
  }
  if (callback.searchParams.has('error')) return redirectToApp(provider, 'access_denied');
  const code = callback.searchParams.get('code');
  if (!code) return redirectToApp(provider, 'connection_failed');

  const tokenResponse = await sendToProvider(config.tokenEndpoint, {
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
  });
  if (!tokenResponse.ok) {
    logger.error(`${provider} sign-in token exchange failed with status`, undefined, { status: tokenResponse.status });
    return redirectToApp(provider, 'connection_failed');
  }
  const token = await parseJson<{ access_token?: unknown }>(tokenResponse, `${provider} token exchange`);
  if (typeof token.access_token !== 'string' || !token.access_token) {
    throw new Error(`${provider} token response did not include an access token.`);
  }

  const profileResponse = await sendToProvider(config.userInfoEndpoint, { headers: { Authorization: `Bearer ${token.access_token}` } });
  if (!profileResponse.ok) {
    logger.error(`${provider} sign-in profile lookup failed with status`, undefined, { status: profileResponse.status });
    return redirectToApp(provider, 'connection_failed');
  }
  const profile = await parseJson<{ sub?: unknown; email?: unknown; email_verified?: unknown; name?: unknown }>(
    profileResponse, `${provider} profile lookup`);
  if (typeof profile.sub !== 'string' || !profile.sub) {
    throw new Error(`${provider} profile response did not include a stable subject identifier.`);
  }
  const { email } = profile;
  if (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
    return redirectToApp(provider, 'email_missing');
  }
  if (profile.email_verified !== true) return redirectToApp(provider, 'email_unverified');

  const user = await signInWithProviderIdentity({
    provider, subject: profile.sub, email, name: typeof profile.name === 'string' ? profile.name : null,
  });
  const { accessToken, refreshToken } = await createAuthSession({ userId: user.id, email: user.email });
  const response = redirectToApp(provider, 'success');
  response.cookies.set(TOKEN_COOKIE_NAME, accessToken, cookieOptions('/', ACCESS_TOKEN_MAX_AGE_SECONDS));
  response.cookies.set(REFRESH_COOKIE_NAME, refreshToken, cookieOptions('/', REFRESH_TOKEN_MAX_AGE_SECONDS));
  return response;
}
