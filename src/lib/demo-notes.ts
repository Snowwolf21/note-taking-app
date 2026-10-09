export interface DemoNote {
  title: string;
  content: string;
  tags: string[];
  isArchived: boolean;
}

export const INITIAL_DEMO_NOTES: DemoNote[] = [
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
