import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth';
import { getNoteOwner, getNoteOwnerWhere } from '@/lib/note-ownership';

// ─── Zod Schemas ─────────────────────────────────────────────────────────────

const CreateNoteSchema = z.object({
  title: z.string().max(200, 'Title must be 200 characters or fewer').optional().default(''),
  content: z.string().max(50_000, 'Content must be 50,000 characters or fewer').optional().default(''),
  tags: z.array(z.string().max(50)).max(20).optional().default([]),
  isArchived: z.boolean().optional().default(false),
  isDraft: z.boolean().optional().default(false),
}).superRefine(({ title, content, isDraft }, ctx) => {
  if (!isDraft && !title.trim()) {
    ctx.addIssue({ code: 'custom', path: ['title'], message: 'Title is required' });
  }
  if (!isDraft && !content.trim()) {
    ctx.addIssue({ code: 'custom', path: ['content'], message: 'Content is required' });
  }
});


const INITIAL_DEMO_NOTES = [
  {
    title: 'React 19 & Server Components Architecture',
    content: `React Server Components (RSC) allow components to render on the server and stream to the browser.

### Key Benefits:
- **Zero Bundle Size**: Server components do not ship JS code to client browsers.
- **Direct Database Access**: Fetch data right inside async server components.
- **Automatic Code Splitting**: Client components imported inside server components are split into small lazy chunks.

\`\`\`tsx
export async function NotesList() {
  const notes = await db.note.findMany();
  return <ul role="list">{notes.map(n => <li key={n.id}>{n.title}</li>)}</ul>;
}
\`\`\``,
    tags: ['React', 'Architecture', 'Dev'],
    isArchived: false,
  },
  {
    title: 'Weekly Sprint & Design System Review',
    content: `### Agenda Items for Monday Sync:
1. Review Figma design mockups & typography scale.
2. Confirm keyboard shortcuts (\`Cmd+N\` for New Note, \`Cmd+S\` for Save).
3. Test screen reader accessibility for form validation alerts.
4. Verify database persistence with SQLite & Prisma.

**Action Items:**
- [x] Create Figma color tokens
- [x] Implement theme switcher (Light, Dark, Sepia, Slate)
- [ ] Conduct lighthouse accessibility audit`,
    tags: ['Work', 'Meeting', 'Design'],
    isArchived: false,
  },
  {
    title: 'Idea: AI Voice-to-Text Memos',
    content: `Brainstorming session for voice note integration:
- Record short 30-second audio clips using the browser MediaRecorder API.
- Send payload to Gemini API for instant transcription and automatic tag generation.
- Save summary directly into Inkwell notes workspace!`,
    tags: ['Ideas', 'Personal', 'AI'],
    isArchived: false,
  },
  {
    title: 'Frontend Mentor Challenge Checklist',
    content: `Comprehensive checklist for the note-taking web app challenge:

* [x] Create, read, update, and delete notes
* [x] Archive notes
* [x] View all notes & view archived notes
* [x] View notes with specific tags
* [x] Search notes by title, tag, and content
* [x] Select color theme (Light, Dark, Sepia, Slate)
* [x] Select font theme (Sans-serif, Serif, Monospace)
* [x] Form validation error states & messages
* [x] 100% Keyboard navigation & focus rings
* [x] Responsive layout (Mobile, Tablet, Desktop)
* [x] Save details to SQLite database
* [x] User authentication (Register, Login, Password Reset)`,
    tags: ['Dev', 'A11y', 'Checklist'],
    isArchived: true,
  },
];

export async function GET(req: Request) {
  try {
    const currentUser = await getCurrentUser();
    const owner = await getNoteOwner(currentUser);
    const ownerWhere = getNoteOwnerWhere(owner);

    const { searchParams } = new URL(req.url);
    const tag = searchParams.get('tag');
    const search = searchParams.get('search');
    const drafts = searchParams.get('view') === 'drafts';
    const archived = searchParams.get('archived') === 'true';

    if (drafts && !currentUser) {
      return NextResponse.json({ error: 'Sign in to view drafts' }, { status: 401 });
    }

    // Check count for user/guest session, seed if 0 notes exist
    const count = await db.note.count({ where: ownerWhere });
    if (count === 0) {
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

    const whereClause = drafts
      ? { ...ownerWhere, isDraft: true }
      : { ...ownerWhere, isDraft: false, isArchived: archived };
    const [allCount, archivedCount, draftsCount] = await Promise.all([
      db.note.count({ where: { ...ownerWhere, isDraft: false, isArchived: false } }),
      db.note.count({ where: { ...ownerWhere, isDraft: false, isArchived: true } }),
      db.note.count({ where: { ...ownerWhere, isDraft: true } }),
    ]);

    let notes = await db.note.findMany({
      where: whereClause,
      orderBy: { updatedAt: 'desc' },
    });

    let formattedNotes = (notes as any[]).map((n) => ({
      ...n,
      tags: typeof n.tags === 'string' ? JSON.parse(n.tags || '[]') : n.tags,
    }));

    if (tag) {
      const targetTag = tag.toLowerCase().trim();
      formattedNotes = formattedNotes.filter((n) =>
        Array.isArray(n.tags) && n.tags.some((t: string) => t.toLowerCase() === targetTag)
      );
    }

    if (search && search.trim() !== '') {
      const q = search.toLowerCase().trim();
      formattedNotes = formattedNotes.filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          n.content.toLowerCase().includes(q) ||
          (Array.isArray(n.tags) && n.tags.some((t: string) => t.toLowerCase().includes(q)))
      );
    }

    return NextResponse.json({
      notes: formattedNotes,
      counts: { all: allCount, archived: archivedCount, drafts: draftsCount },
    });
  } catch (error) {
    console.error('Error fetching notes:', error);
    return NextResponse.json({ error: 'Failed to fetch notes' }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const currentUser = await getCurrentUser();
    const owner = await getNoteOwner(currentUser);
    const body = await req.json();

    const parsed = CreateNoteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }
    const { title, content, tags, isArchived, isDraft } = parsed.data;
    if (isDraft && !currentUser) {
      return NextResponse.json({ error: 'Sign in to save drafts' }, { status: 401 });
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

    return NextResponse.json({
      note: {
        ...note,
        tags,
      },
    });
  } catch (error) {
    console.error('Error creating note:', error);
    return NextResponse.json({ error: 'Failed to create note' }, { status: 500 });
  }
}
