import { timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { checkSession } from '@/lib/session-user';
import { assertTokenEncryptionConfigured, LinkedInConfigurationError } from '@/lib/linkedin';
import { getSocialProviderConfig, parseSocialProvider } from '@/lib/social';
import { withRequestContext } from '@/lib/request-context';
import { logger } from '@/lib/logger';
import { completeConnection } from '@/server/social/connect';

/** Where Facebook, X and Threads send the user back after they allow (or refuse) the connection. */

/** Back to the app with the result in `?social=`, and the one-time state cookie gone. */
function redirectResult(provider: string, result: string) {
  const destination = new URL('/', process.env.APP_URL!);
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

const sameSecret = (a: string, b: string) =>
  Buffer.byteLength(a) === Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a), Buffer.from(b));

async function handleGET(request: Request, { params }: { params: Promise<{ provider: string }> }) {
  const provider = parseSocialProvider((await params).provider);
  if (!provider || provider === 'linkedin') {
    return NextResponse.json({ error: 'Unsupported social provider callback.' }, { status: 404 });
  }

  let config: ReturnType<typeof getSocialProviderConfig>;
  try {
    assertTokenEncryptionConfigured();
    config = getSocialProviderConfig(provider);
  } catch (error) {
    if (error instanceof LinkedInConfigurationError) return NextResponse.json({ error: error.message }, { status: 503 });
    logger.error(`Could not configure ${provider} callback`, error);
    return NextResponse.json({ error: 'Social account authorization is unavailable.' }, { status: 500 });
  }

  let state: { state?: string; userId?: string; codeVerifier?: string };
  try {
    const rawState = (await cookies()).get(`social_oauth_state_${provider}`)?.value;
    if (!rawState) return redirectResult(provider, 'invalid_state');
    state = JSON.parse(rawState);
  } catch {
    return redirectResult(provider, 'invalid_state');
  }

  // The state proves this answer belongs to the connection this browser started.
  const callbackUrl = new URL(request.url);
  const returnedState = callbackUrl.searchParams.get('state');
  if (!returnedState || !state.state || !sameSecret(returnedState, state.state)) return redirectResult(provider, 'invalid_state');

  const session = await checkSession();
  if (!session.ok) return redirectResult(provider, 'unavailable');
  if (!session.user) return redirectResult(provider, 'auth_required');
  if (session.user.id !== state.userId) return redirectResult(provider, 'invalid_state');
  if (callbackUrl.searchParams.has('error')) return redirectResult(provider, 'access_denied');
  const code = callbackUrl.searchParams.get('code');
  if (!code) return redirectResult(provider, 'connection_failed');

  try {
    return redirectResult(provider, await completeConnection(provider, config, code, state.codeVerifier, session.user.id));
  } catch (error) {
    logger.error(`Error completing ${provider} authorization`, error);
    return redirectResult(provider, 'connection_failed');
  }
}

export const GET = withRequestContext(handleGET);
