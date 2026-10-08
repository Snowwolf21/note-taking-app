import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { isSameOriginSocialRequest } from '@/lib/social';

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSameOriginSocialRequest(request)) {
    return NextResponse.json({ error: 'Cross-origin request rejected.' }, { status: 403 });
  }

  const user = await getCurrentUser();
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
    console.error('Error disconnecting social destination:', error);
    return NextResponse.json({ error: 'Could not disconnect social account.' }, { status: 500 });
  }
}
