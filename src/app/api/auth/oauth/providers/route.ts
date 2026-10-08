import { NextResponse } from 'next/server';
import { getConfiguredAuthOAuthProviders } from '@/lib/auth-oauth';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(
    { providers: getConfiguredAuthOAuthProviders() },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
