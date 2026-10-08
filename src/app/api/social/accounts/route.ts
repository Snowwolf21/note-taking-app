import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { getConfiguredSocialProviders } from '@/lib/social';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Sign in to view connected social accounts.' }, { status: 401 });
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
    });
  } catch (error) {
    console.error('Error fetching social destinations:', error);
    return NextResponse.json({ error: 'Could not load social destinations.' }, { status: 500 });
  }
}
