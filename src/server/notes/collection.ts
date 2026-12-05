import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { db } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { getNoteOwner, getNoteOwnerWhere } from '@/lib/note-ownership';
import { INITIAL_DEMO_NOTES } from '@/lib/demo-notes';
import { GUEST_NOTE_CAP, limitNoteWrite, maySeedGuest } from './limits';
import { trashCutoff } from '@/lib/trash';
import { toNoteResponse, toNoteSummary } from '@/lib/note-response';
import { logger } from '@/lib/logger';
import { createErrorResponse, unexpectedErrorResponse } from '@/lib/api-response';
import { readJsonObject } from '@/lib/api-request';

// ─── Zod Schemas ─────────────────────────────────────────────────────────────

const CreateNoteSchema = z.object({
  title: z.string().max(200, 'Title must be 200 characters or fewer').optional().default(''),
  content: z.string().max(50_000, 'Content must be 50,000 characters or fewer').optional().default(''),
  tags: z.array(z.string().max(50)).max(20).optional().default([]),
  isArchived: z.boolean().optional().default(false),
  isDraft: z.boolean().optional().default(false),
}).refine(({ title, content, tags }) => Boolean(title.trim() || content.trim() || tags.length), {
  // Autosave must accept half-written notes, so only a completely empty one is rejected.
  message: 'Write something before saving',
});


export async function GET(req: Request) {
  const requestId = req.headers.get('x-request-id') || undefined;
  const log = logger.child({ module: 'api/notes', requestId });

  try {
    const currentUser = await getCurrentUser();
    const owner = await getNoteOwner(currentUser);
    const ownerWhere = getNoteOwnerWhere(owner);

    const { searchParams } = new URL(req.url);
    const tag = searchParams.get('tag');
    const search = searchParams.get('search');
    const drafts = searchParams.get('view') === 'drafts';
    const trash = searchParams.get('view') === 'trash';
    const archived = searchParams.get('archived') === 'true';

    if (drafts && !currentUser) {
      return createErrorResponse('Sign in to view drafts', 401, requestId);
    }

    // 1. One-time seeding for first-time guest sessions (never resurrect after user deletion)
    const cookieStore = await cookies();
    const guestSeededCookie = 'inkwell_guest_seeded';
    if (!currentUser && !cookieStore.has(guestSeededCookie)) {
      const existingCount = await db.note.count({ where: ownerWhere });
      // A script that drops its cookies is a new guest each time: past a limit per address, no sample notes.
      if (existingCount === 0 && await maySeedGuest(req)) {
        await db.note.createMany({
          data: INITIAL_DEMO_NOTES.map((demoNote) => ({
            ...owner,
            title: demoNote.title,
            content: demoNote.content,
            tags: JSON.stringify(demoNote.tags),
            isArchived: demoNote.isArchived,
          })),
        });
      }
      cookieStore.set(guestSeededCookie, '1', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 365,
      });
    }

    // There is no scheduler, so a visit clears out the owner's expired trash. The same read gives the trash
    // count, and the delete only runs when something has expired, so a list load is normally read-only.
    const trashStats = await db.note.aggregate({
      where: { ...ownerWhere, deletedAt: { not: null } },
      _count: { _all: true },
      _min: { deletedAt: true },
    });
    let trashCount = trashStats._count._all;
    const cutoff = trashCutoff();
    if (trashStats._min.deletedAt && trashStats._min.deletedAt < cutoff) {
      try {
        const purged = await db.note.deleteMany({ where: { ...ownerWhere, deletedAt: { lt: cutoff } } });
        trashCount -= purged.count;
      } catch (error) {
        log.error('Could not remove expired trash', error);
      }
    }

    // 2. Build database-level where clause for status, tags, and search query
    const whereClause: Record<string, unknown> = {
      ...ownerWhere,
      ...(trash
        ? { deletedAt: { not: null } }
        : { deletedAt: null, isDraft: drafts, ...(drafts ? {} : { isArchived: archived }) }),
    };

    if (tag && tag.trim()) {
      whereClause.tags = { contains: `"${tag.trim()}"` };
    }

    if (search && search.trim()) {
      const q = search.trim();
      whereClause.OR = [
        { title: { contains: q } },
        { content: { contains: q } },
        { tags: { contains: q } },
      ];
    }

    // 3. Pagination parameters (cursor-based with offset fallback)
    const rawLimit = searchParams.get('limit');
    const limit = rawLimit ? Math.min(Math.max(parseInt(rawLimit, 10) || 50, 1), 100) : 50;
    const cursor = searchParams.get('cursor');
    const pageParam = searchParams.get('page');
    const page = pageParam ? Math.max(parseInt(pageParam, 10) || 1, 1) : null;

    let validCursor: string | undefined = undefined;
    if (cursor) {
      const cursorRecord = await db.note.findFirst({
        where: { id: cursor, ...ownerWhere },
        select: { id: true },
      });
      if (cursorRecord) validCursor = cursor;
    }

    const isOffsetMode = !validCursor && Boolean(page && page > 1);
    const skip = isOffsetMode ? (page! - 1) * limit : (validCursor ? 1 : 0);

    // 4. Count aggregations and paginated notes fetch
    const [liveGroups, totalCount, rawNotes] = await Promise.all([
      db.note.groupBy({
        by: ['isDraft', 'isArchived'],
        where: { ...ownerWhere, deletedAt: null },
        _count: { _all: true },
      }),
      db.note.count({ where: whereClause }),
      db.note.findMany({
        where: whereClause,
        orderBy: [
          trash ? { deletedAt: 'desc' } : { updatedAt: 'desc' },
          { id: 'desc' },
        ],
        take: limit + 1,
        skip,
        ...(validCursor ? { cursor: { id: validCursor } } : {}),
      }),
    ]);

    const countWhere = (match: (group: { isDraft: boolean; isArchived: boolean }) => boolean) =>
      liveGroups.filter(match).reduce((sum, group) => sum + group._count._all, 0);
    const allCount = countWhere((group) => !group.isDraft && !group.isArchived);
    const archivedCount = countWhere((group) => !group.isDraft && group.isArchived);
    const draftsCount = countWhere((group) => group.isDraft);

    const hasMore = rawNotes.length > limit;
    const items = hasMore ? rawNotes.slice(0, limit) : rawNotes;
    const nextCursor = hasMore && items.length > 0 ? items[items.length - 1].id : null;

    return NextResponse.json({
      notes: items.map(toNoteSummary),
      pagination: {
        total: totalCount,
        limit,
        hasMore,
        nextCursor,
        page: page || (validCursor ? null : 1),
      },
      counts: { all: allCount, archived: archivedCount, drafts: draftsCount, trash: trashCount },
    });
  } catch (error) {
    log.error('Error fetching notes', error);
    return unexpectedErrorResponse(error, 'Failed to fetch notes', requestId);
  }
}

export async function POST(req: Request) {
  const requestId = req.headers.get('x-request-id') || undefined;
  const log = logger.child({ module: 'api/notes', requestId });

  try {
    const currentUser = await getCurrentUser();
    const owner = await getNoteOwner(currentUser);
    const read = await readJsonObject(req, requestId);
    if (!read.ok) return read.response;

    const parsed = CreateNoteSchema.safeParse(read.body);
    if (!parsed.success) {
      return createErrorResponse(parsed.error.issues[0].message, 400, requestId);
    }
    const { title, content, tags, isArchived, isDraft } = parsed.data;
    if (isDraft && !currentUser) {
      return createErrorResponse('Sign in to save drafts', 401, requestId);
    }

    const limited = await limitNoteWrite(req, owner, 'create', requestId);
    if (limited) return limited;
    if (!currentUser && await db.note.count({ where: getNoteOwnerWhere(owner) }) >= GUEST_NOTE_CAP) {
      return createErrorResponse(`Guests can keep up to ${GUEST_NOTE_CAP} notes. Create a free account to keep more.`, 403, requestId);
    }

    const note = await db.note.create({
      data: {
        ...owner,
        title: title.trim(),
        content: content.trim(),
        tags: JSON.stringify(tags),
        isArchived: isDraft ? false : isArchived,
        isDraft,
      },
    });

    log.info('Note created successfully', { noteId: note.id, isDraft });

    return NextResponse.json({
      note: toNoteResponse(note, tags),
    }, {
      headers: requestId ? { 'x-request-id': requestId } : undefined,
    });
  } catch (error) {
    log.error('Error creating note', error);
    return unexpectedErrorResponse(error, 'Failed to create note', requestId);
  }
}
