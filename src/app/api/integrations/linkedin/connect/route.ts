import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import {
  assertTokenEncryptionConfigured,
  getLinkedInConfig,
  LinkedInConfigurationError,
} from '@/lib/linkedin';

const STATE_COOKIE = 'linkedin_oauth_state';
const CALLBACK_PATH = '/api/integrations/linkedin/callback';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Sign in before connecting LinkedIn.' }, { status: 401 });
  }

  try {
    const config = getLinkedInConfig();
    assertTokenEncryptionConfigured();
    const state = randomBytes(32).toString('base64url');
    const authorizeUrl = new URL('https://www.linkedin.com/oauth/v2/authorization');
    authorizeUrl.searchParams.set('response_type', 'code');
    authorizeUrl.searchParams.set('client_id', config.clientId);
    authorizeUrl.searchParams.set('redirect_uri', config.redirectUri);
    authorizeUrl.searchParams.set('state', state);
    authorizeUrl.searchParams.set('scope', 'openid profile w_member_social');

    const response = NextResponse.redirect(authorizeUrl);
    response.cookies.set(STATE_COOKIE, `${state}:${user.id}`, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
      path: CALLBACK_PATH,
      maxAge: 10 * 60,
    });
    return response;
  } catch (error) {
    if (error instanceof LinkedInConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error('Error starting LinkedIn OAuth:', error);
    return NextResponse.json({ error: 'Could not start LinkedIn authorization.' }, { status: 500 });
  }
}
