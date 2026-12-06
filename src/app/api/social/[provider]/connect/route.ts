import { createHash, randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { checkSession } from '@/lib/session-user';
import {
  assertTokenEncryptionConfigured,
  LinkedInConfigurationError,
  startLinkedInAuthorization,
} from '@/lib/linkedin';
import {
  getSocialProviderConfig,
  parseSocialProvider,
} from '@/lib/social';
import { withRequestContext } from '@/lib/request-context';
import { logger } from '@/lib/logger';

async function handleGET(
  _request: Request,
  { params }: { params: Promise<{ provider: string }> }
) {
  const { provider: providerValue } = await params;
  const provider = parseSocialProvider(providerValue);
  if (!provider) {
    return NextResponse.json({ error: 'Unsupported social provider.' }, { status: 404 });
  }

  const session = await checkSession();
  if (!session.ok) return session.response;
  const { user } = session;
  if (!user) {
    return NextResponse.json({ error: 'Sign in before connecting social accounts.' }, { status: 401 });
  }

  try {
    assertTokenEncryptionConfigured();
    if (provider === 'linkedin') return startLinkedInAuthorization(user.id);

    const config = getSocialProviderConfig(provider);
    const state = randomBytes(32).toString('base64url');
    let codeVerifier: string | undefined;
    const authorizeUrl = new URL(config.authorizationEndpoint);
    authorizeUrl.searchParams.set('client_id', config.clientId);
    authorizeUrl.searchParams.set('redirect_uri', config.redirectUri);
    authorizeUrl.searchParams.set('response_type', 'code');
    authorizeUrl.searchParams.set('state', state);

    if (provider === 'x') {
      codeVerifier = randomBytes(32).toString('base64url');
      const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');
      authorizeUrl.searchParams.set('code_challenge', codeChallenge);
      authorizeUrl.searchParams.set('code_challenge_method', 'S256');
    }

    authorizeUrl.searchParams.set('scope', config.scopes.join(provider === 'threads' ? ',' : ' '));
    if (provider === 'facebook') authorizeUrl.searchParams.set('auth_type', 'rerequest');

    const response = NextResponse.redirect(authorizeUrl);
    response.cookies.set(
      `social_oauth_state_${provider}`,
      JSON.stringify({ state, userId: user.id, codeVerifier }),
      {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: `/api/social/${provider}/callback`,
        maxAge: 10 * 60,
      }
    );
    return response;
  } catch (error) {
    if (error instanceof LinkedInConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    logger.error(`Error starting ${provider} authorization`, error);
    return NextResponse.json({ error: 'Could not start social account authorization.' }, { status: 500 });
  }
}

export const GET = withRequestContext(handleGET);
