import type { ComponentProps } from 'react';
import type { NoteEditor } from '@/components/NoteEditor';
import type { TrashedNote } from '@/components/editor/TrashedNote';
import { lazyComponent } from '@/lib/lazy-component';

const messages = {
  loading: 'Opening note…',
  failed: 'The editor couldn’t be loaded. Your note is safe. Check your connection and try again.',
};

// The editor is most of the app's JavaScript, and the note list does not need it.
const editor = lazyComponent<ComponentProps<typeof NoteEditor>>(
  () => import('@/components/NoteEditor').then((module) => module.NoteEditor),
  messages,
);
const trashedNote = lazyComponent<ComponentProps<typeof TrashedNote>>(
  () => import('@/components/editor/TrashedNote').then((module) => module.TrashedNote),
  messages,
);

export const LazyNoteEditor = editor.Component;
export const LazyTrashedNote = trashedNote.Component;

/** Put `data-opens-editor` on anything that leads to the editor, so it loads before the click. */
export function preloadEditorOnIntent(event: { target: EventTarget }) {
  if (event.target instanceof Element && event.target.closest('[data-opens-editor]')) editor.preload();
}
