import { NextResponse } from 'next/server';
import {
  isAuthOAuthProvider,
  OAuthConfigurationError,
  startAuthOAuth,
} from '@/lib/auth-oauth';

export async function GET(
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
    console.error('Could not start social sign-in:', error);
    return NextResponse.json({ error: 'Could not start social sign-in.' }, { status: 500 });
  }
}
