import { NextResponse } from 'next/server';
import {
  completeAuthOAuth,
  isAuthOAuthProvider,
  OAuthConfigurationError,
  redirectAuthOAuthError,
} from '@/lib/auth-oauth';

export async function GET(
  request: Request,
  { params }: { params: Promise<{ provider: string }> },
) {
  const { provider: value } = await params;
  if (!isAuthOAuthProvider(value)) {
    return NextResponse.json({ error: 'Unsupported sign-in provider.' }, { status: 404 });
  }
  try {
    return await completeAuthOAuth(value, request);
  } catch (error) {
    if (error instanceof OAuthConfigurationError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error('Could not complete social sign-in:', error);
    return redirectAuthOAuthError(value, 'connection_failed');
  }
}
