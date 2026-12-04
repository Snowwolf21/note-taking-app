import { markdownToPlainText } from './markdown-plain-text';

export const NOTE_PREVIEW_LENGTH = 80;

/** The plain-text start of a note that the note list shows under its title. */
export function notePreview(content: string): string {
  return markdownToPlainText(content.slice(0, 400)).replace(/\s+/g, ' ').trim().slice(0, NOTE_PREVIEW_LENGTH).trimEnd();
}
