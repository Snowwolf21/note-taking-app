import { NextResponse } from 'next/server';
import { checkSession } from '@/lib/session-user';
import { db } from '@/lib/db';
import { isSameOriginSocialRequest } from '@/lib/social';
import { withRequestContext } from '@/lib/request-context';
import { logger } from '@/lib/logger';

async function handleDELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSameOriginSocialRequest(request)) {
    return NextResponse.json({ error: 'Cross-origin request rejected.' }, { status: 403 });
  }

  const session = await checkSession();
  if (!session.ok) return session.response;
  const { user } = session;
  if (!user) {
    return NextResponse.json({ error: 'Sign in to disconnect social accounts.' }, { status: 401 });
  }

  try {
    const { id } = await params;
    const account = await db.socialAccount.findFirst({
      where: { id, userId: user.id },
      select: { provider: true },
    });
    if (!account) {
      return NextResponse.json({ error: 'Social account not found.' }, { status: 404 });
    }

    await db.$transaction([
      db.socialAccount.delete({ where: { id } }),
      ...(account.provider === 'LINKEDIN'
        ? [db.linkedInConnection.deleteMany({ where: { userId: user.id } })]
        : []),
    ]);
    return NextResponse.json({ success: true });
  } catch (error) {
    logger.error('Error disconnecting social destination', error);
    return NextResponse.json({ error: 'Could not disconnect social account.' }, { status: 500 });
  }
}

export const DELETE = withRequestContext(handleDELETE);
