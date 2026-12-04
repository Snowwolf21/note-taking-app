import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { z } from 'zod';
import { db } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { getNoteOwner, getNoteOwnerWhere } from '@/lib/note-ownership';
import { INITIAL_DEMO_NOTES } from '@/lib/demo-notes';
import { trashCutoff } from '@/lib/trash';
import { safeParseTags } from '@/lib/utils';
import { logger } from '@/lib/logger';
import { createErrorResponse } from '@/lib/api-response';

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
  const log = logger.child({ module: 'api/v1/notes', requestId });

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
      if (existingCount === 0) {
        for (const demoNote of INITIAL_DEMO_NOTES) {
          await db.note.create({
            data: {
              ...owner,
              title: demoNote.title,
              content: demoNote.content,
              tags: JSON.stringify(demoNote.tags),
              isArchived: demoNote.isArchived,
            },
          });
        }
      }
      cookieStore.set(guestSeededCookie, '1', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 60 * 24 * 365,
      });
    }

    // There is no scheduler, so each visit clears out the owner's expired trash.
    try {
      await db.note.deleteMany({ where: { ...ownerWhere, deletedAt: { lt: trashCutoff() } } });
    } catch (error) {
      log.error('Could not remove expired trash', error);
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
    const [allCount, archivedCount, draftsCount, trashCount, totalCount, rawNotes] = await Promise.all([
      db.note.count({ where: { ...ownerWhere, deletedAt: null, isDraft: false, isArchived: false } }),
      db.note.count({ where: { ...ownerWhere, deletedAt: null, isDraft: false, isArchived: true } }),
      db.note.count({ where: { ...ownerWhere, deletedAt: null, isDraft: true } }),
      db.note.count({ where: { ...ownerWhere, deletedAt: { not: null } } }),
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

    const hasMore = rawNotes.length > limit;
    const items = hasMore ? rawNotes.slice(0, limit) : rawNotes;
    const nextCursor = hasMore && items.length > 0 ? items[items.length - 1].id : null;

    const formattedNotes = items.map((n) => ({
      ...n,
      tags: safeParseTags(n.tags),
    }));

    return NextResponse.json({
      notes: formattedNotes,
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
    return createErrorResponse('Failed to fetch notes', 500, requestId);
  }
}

export async function POST(req: Request) {
  const requestId = req.headers.get('x-request-id') || undefined;
  const log = logger.child({ module: 'api/v1/notes', requestId });

  try {
    const currentUser = await getCurrentUser();
    const owner = await getNoteOwner(currentUser);
    const body = await req.json();

    const parsed = CreateNoteSchema.safeParse(body);
    if (!parsed.success) {
      return createErrorResponse(parsed.error.issues[0].message, 400, requestId);
    }
    const { title, content, tags, isArchived, isDraft } = parsed.data;
    if (isDraft && !currentUser) {
      return createErrorResponse('Sign in to save drafts', 401, requestId);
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
      note: {
        ...note,
        tags,
      },
    }, {
      headers: requestId ? { 'x-request-id': requestId } : undefined,
    });
  } catch (error) {
    log.error('Error creating note', error);
    return createErrorResponse('Failed to create note', 500, requestId);
  }
}
