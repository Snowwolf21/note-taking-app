import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { isSameOriginRequest } from '@/lib/linkedin';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Sign in to view connected accounts.' }, { status: 401 });
  }

  try {
    const connection = await db.socialAccount.findFirst({
      where: { userId: user.id, provider: 'LINKEDIN', accountType: 'MEMBER' },
      select: { displayName: true, expiresAt: true },
    });
    return NextResponse.json({
      connected: Boolean(connection),
      displayName: connection?.displayName ?? null,
      expiresAt: connection?.expiresAt ?? null,
    });
  } catch (error) {
    console.error('Error fetching LinkedIn connection status:', error);
    return NextResponse.json({ error: 'Could not load LinkedIn connection status.' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: 'Cross-origin request rejected.' }, { status: 403 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Sign in to disconnect LinkedIn.' }, { status: 401 });
  }

  try {
    await db.$transaction([
      db.socialAccount.deleteMany({ where: { userId: user.id, provider: 'LINKEDIN' } }),
      db.linkedInConnection.deleteMany({ where: { userId: user.id } }),
    ]);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error disconnecting LinkedIn account:', error);
    return NextResponse.json({ error: 'Could not disconnect LinkedIn.' }, { status: 500 });
  }
}
