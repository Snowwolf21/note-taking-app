import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { getConfiguredSocialProviders } from '@/lib/social';
import { logger } from '@/lib/logger';
import { createErrorResponse } from '@/lib/api-response';

export async function GET(request: Request) {
  const requestId = request.headers.get('x-request-id') || undefined;
  const log = logger.child({ module: 'api/social/accounts', requestId });

  const user = await getCurrentUser();
  if (!user) {
    return createErrorResponse('Sign in to view connected social accounts.', 401, requestId);
  }

  try {
    const accounts = await db.socialAccount.findMany({
      where: { userId: user.id },
      orderBy: [{ provider: 'asc' }, { displayName: 'asc' }],
      select: {
        id: true,
        provider: true,
        accountType: true,
        displayName: true,
        expiresAt: true,
      },
    });
    return NextResponse.json({
      accounts: accounts.map((account) => ({
        ...account,
        needsReauthorization: account.expiresAt !== null && account.expiresAt <= new Date(),
      })),
      configuredProviders: getConfiguredSocialProviders(),
    }, {
      headers: requestId ? { 'x-request-id': requestId } : undefined,
    });
  } catch (error) {
    log.error('Error fetching social destinations', error);
    return createErrorResponse('Could not load social destinations.', 500, requestId);
  }
}
