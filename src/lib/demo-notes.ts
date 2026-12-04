export interface DemoNote {
  title: string;
  content: string;
  tags: string[];
  isArchived: boolean;
}

export const INITIAL_DEMO_NOTES: DemoNote[] = [
  {
    title: 'Post idea: what I learned from saying no',
    content: `Last month I turned down three projects. Here is what happened.

1. The work I kept got better.
2. Two of the three came back with a clearer brief.
3. Nobody was upset for longer than a day.

**Closing question:** what did you say no to this year?`,
    tags: ['Posts'],
    isArchived: false,
  },
  {
    title: 'Weekly plan',
    content: `- [x] Send the proposal
- [ ] Book the dentist
- [ ] Draft the Thursday post

> One important thing before lunch.`,
    tags: ['Planning'],
    isArchived: false,
  },
  {
    title: 'Welcome to Inkwell',
    content: `This is your notebook. Change anything here; it saves as you type.

- Press **/** outside a note to search
- Add a tag under the title to group notes
- Use **Publish** to send a note to your connected social accounts

Everything stays private until you publish it.`,
    tags: ['Start here'],
    isArchived: false,
  },
  {
    title: 'Finished: newsletter outline',
    content: 'Archived notes live here. They are out of the way but still searchable.',
    tags: ['Posts'],
    isArchived: true,
  },
];
