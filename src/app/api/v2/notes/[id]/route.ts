import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { getCurrentUser, getOrCreateGuestId } from '@/lib/auth';

// ─── Zod Schemas ─────────────────────────────────────────────────────────────

const UpdateNoteSchema = z.object({
  title: z.string().max(200, 'Title must be 200 characters or fewer').optional(),
  content: z.string().max(50_000, 'Content must be 50,000 characters or fewer').optional(),
  tags: z.array(z.string().max(50)).max(20).optional(),
  isArchived: z.boolean().optional(),
  isDraft: z.boolean().optional(),
});

const ArchiveNoteSchema = z.object({
  isArchived: z.boolean({ message: 'isArchived must be a boolean' }),
});

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const currentUser = await getCurrentUser();
    const expectedId = currentUser ? currentUser.id : await getOrCreateGuestId();

    const note = await db.note.findUnique({
      where: { id },
    });

    if (!note) {
      return NextResponse.json({ error: 'Note not found' }, { status: 404 });
    }

    if (note.userId !== expectedId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (note.isDraft && !currentUser) {
      return NextResponse.json({ error: 'Sign in to access drafts' }, { status: 401 });
    }

    const tags = typeof note.tags === 'string' ? JSON.parse(note.tags || '[]') : note.tags;
    const formattedDate = new Date(note.updatedAt).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    return NextResponse.json({
      note: {
        ...note,
        tags,
        formattedDate,
        apiVersion: 'v2',
      },
    });
  } catch (error) {
    console.error('Error fetching note V2:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const currentUser = await getCurrentUser();
    const expectedId = currentUser ? currentUser.id : await getOrCreateGuestId();
    const body = await req.json();
    const parsed = UpdateNoteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }
    const { title, content, tags, isArchived, isDraft } = parsed.data;

    const existing = await db.note.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Note not found' }, { status: 404 });
    }

    if (existing.userId !== expectedId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if ((existing.isDraft || isDraft === true) && !currentUser) {
      return NextResponse.json({ error: 'Sign in to save drafts' }, { status: 401 });
    }

    const nextTitle = title ?? existing.title;
    const nextContent = content ?? existing.content;
    const nextIsDraft = isDraft ?? existing.isDraft;
    if (!nextIsDraft && (!nextTitle.trim() || !nextContent.trim())) {
      return NextResponse.json(
        { error: 'A title and content are required to publish a note.' },
        { status: 400 }
      );
    }

    const updatedNote = await db.note.update({
      where: { id },
      data: {
        title: nextTitle.trim(),
        content: nextContent.trim(),
        ...(tags !== undefined ? { tags: JSON.stringify(tags) } : {}),
        isArchived: nextIsDraft ? false : (isArchived ?? existing.isArchived),
        isDraft: nextIsDraft,
      },
    });

    return NextResponse.json({
      note: {
        ...updatedNote,
        tags: tags ?? (typeof updatedNote.tags === 'string' ? JSON.parse(updatedNote.tags || '[]') : updatedNote.tags),
        apiVersion: 'v2',
      },
    });
  } catch (error) {
    console.error('Error updating note V2:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const currentUser = await getCurrentUser();
    const expectedId = currentUser ? currentUser.id : await getOrCreateGuestId();
    const body = await req.json();

    const parsed = ArchiveNoteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }
    const { isArchived } = parsed.data;

    const existing = await db.note.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Note not found' }, { status: 404 });
    }

    if (existing.userId !== expectedId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (existing.isDraft) {
      return NextResponse.json({ error: 'Drafts cannot be archived' }, { status: 400 });
    }

    const updated = await db.note.update({
      where: { id },
      data: { isArchived },
    });

    return NextResponse.json({
      note: {
        ...updated,
        tags: typeof updated.tags === 'string' ? JSON.parse(updated.tags || '[]') : updated.tags,
        apiVersion: 'v2',
      },
    });
  } catch (error) {
    console.error('Error toggling archive V2:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function DELETE(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const currentUser = await getCurrentUser();
    const expectedId = currentUser ? currentUser.id : await getOrCreateGuestId();

    const existing = await db.note.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: 'Note not found' }, { status: 404 });
    }

    if (existing.userId !== expectedId) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (existing.isDraft && !currentUser) {
      return NextResponse.json({ error: 'Sign in to delete drafts' }, { status: 401 });
    }

    await db.note.delete({ where: { id } });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting note V2:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
