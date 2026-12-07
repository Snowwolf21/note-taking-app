import { markdownToPlainText } from '@/lib/markdown-plain-text';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { checkSession } from '@/lib/session-user';
import { db } from '@/lib/db';
import { isSameOriginSocialRequest } from '@/lib/social';
import { checkRateLimit } from '@/lib/rate-limit';
import { PUBLISH_LIMITS } from '@/lib/social-limits';
import { logger } from '@/lib/logger';
import { createErrorResponse } from '@/lib/api-response';
import { withRequestContext } from '@/lib/request-context';
import { publishToAccount } from '@/server/social/publish-account';

/** Publishes one note to the signed-in user's chosen social accounts. Posting itself: src/server/social. */

const PublishSchema = z.object({
  noteId: z.string().uuid(),
  accountIds: z.array(z.string().uuid()).min(1).max(20),
  requestId: z.string().uuid(),
});

const DAY_MS = 24 * 60 * 60_000;

function tooMany(message: string, retryAfterSeconds: number, reqId?: string) {
  const res = createErrorResponse(message, 429, reqId);
  res.headers.set('Retry-After', String(retryAfterSeconds));
  return res;
}

async function handlePOST(request: Request) {
  const reqId = request.headers.get('x-request-id') || undefined;
  const log = logger.child({ module: 'api/social/publish', requestId: reqId });

  if (!isSameOriginSocialRequest(request)) return createErrorResponse('Cross-origin request rejected.', 403, reqId);

  const session = await checkSession(reqId);
  if (!session.ok) return session.response;
  const { user } = session;
  if (!user) return createErrorResponse('Sign in to publish to social networks.', 401, reqId);

  let refusedWindow: { limit: number; windowMs: number } | null = null;
  try {
    for (const [name, window] of [['minute', PUBLISH_LIMITS.perMinute], ['hour', PUBLISH_LIMITS.perHour]] as const) {
      if (!(await checkRateLimit(`social-publish:${name}:${user.id}`, window))) { refusedWindow = window; break; }
    }
  } catch (error) {
    log.error('Could not verify social publishing rate limit', error);
    return createErrorResponse('Publishing is unavailable because request protection could not be verified.', 503, reqId);
  }
  if (refusedWindow) {
    log.warn('Social publish rate limit triggered', { userId: user.id, windowMs: refusedWindow.windowMs });
    const hourly = refusedWindow.windowMs > 60_000;
    return tooMany(`Too many publish attempts. Try again in ${hourly ? 'an hour' : 'a minute'}.`, refusedWindow.windowMs / 1000, reqId);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const parsed = PublishSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
  const { noteId, accountIds, requestId } = parsed.data;

  try {
    const [note, accounts] = await Promise.all([
      db.note.findFirst({ where: { id: noteId, userId: user.id, deletedAt: null } }),
      db.socialAccount.findMany({ where: { userId: user.id, id: { in: accountIds } } }),
    ]);
    if (!note) return NextResponse.json({ error: 'Note not found.' }, { status: 404 });
    if (accounts.length !== new Set(accountIds).size) {
      return NextResponse.json({ error: 'One or more selected social destinations are no longer connected.' }, { status: 409 });
    }
    // Counted from the posts themselves, so it holds across server instances and a refused request costs nothing.
    // A repeated request (same requestId) only answers with what happened before: its posts are not new.
    const [postedToday, alreadyAttempted] = await Promise.all([
      db.socialPost.count({ where: { userId: user.id, createdAt: { gte: new Date(Date.now() - DAY_MS) } } }),
      db.socialPost.count({ where: { userId: user.id, requestId } }),
    ]);
    if (postedToday + accounts.length - alreadyAttempted > PUBLISH_LIMITS.postsPerDay) {
      const left = Math.max(0, PUBLISH_LIMITS.postsPerDay - postedToday);
      return tooMany(`You can publish ${PUBLISH_LIMITS.postsPerDay} posts a day; ${left} left today. Choose fewer accounts or try again tomorrow.`, DAY_MS / 1000, reqId);
    }
    if (!note.title.trim() || !note.content.trim()) {
      return NextResponse.json({ error: 'A title and content are required before publishing.' }, { status: 400 });
    }
    const commentary = `${note.title.trim()}\n\n${markdownToPlainText(note.content)}`.trim();

    const results = await Promise.all(accounts.map((account) =>
      publishToAccount(account, { userId: user.id, noteId: note.id, requestId, commentary })));

    return NextResponse.json(
      { success: results.every((result) => result.status === 'PUBLISHED'), results },
      { headers: reqId ? { 'x-request-id': reqId } : undefined },
    );
  } catch (error) {
    logger.error('Error publishing to social destinations', error, { requestId: reqId });
    return createErrorResponse('Could not process the social publishing request.', 500, reqId);
  }
}

export const POST = withRequestContext(handlePOST);
