import { NextResponse } from 'next/server';
import {
  isAuthOAuthProvider,
  OAuthConfigurationError,
  startAuthOAuth,
} from '@/lib/auth-oauth';
import { withRequestContext } from '@/lib/request-context';
import { logger } from '@/lib/logger';

async function handleGET(
  _request: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const { provider: value } = await params;
  if (!isAuthOAuthProvider(value)) {
    return NextResponse.json({ error: 'Unsupported sign-in provider.' }, { status: 404 });
  }
  try {
    return await startAuthOAuth(value);
  } catch (error) {
    if (error instanceof OAuthConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    logger.error('Could not start social sign-in', error);
    return NextResponse.json({ error: 'Could not start social sign-in.' }, { status: 500 });
  }
}

export const GET = withRequestContext(handleGET);
