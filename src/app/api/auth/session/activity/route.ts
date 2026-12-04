import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { apiRoute } from '@/lib/api-handler';
import { createErrorResponse } from '@/lib/api-response';

/** Records that the user is active, so the 15-minute idle limit starts again. */
export const POST = apiRoute({ name: 'auth/session/activity' }, async ({ requestId }) => {
  const user = await getCurrentUser();
  if (!user) return createErrorResponse('Session expired', 401, requestId);
  return NextResponse.json({ success: true });
});
