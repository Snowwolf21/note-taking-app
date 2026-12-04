import { describe, expect, it } from 'vitest';
import { notePreview, NOTE_PREVIEW_LENGTH } from './note-preview';

describe('notePreview', () => {
  it('shows the start of a note as one line of plain text', () => {
    expect(notePreview('## Plan\n\n- **ship** it\n- [docs](https://example.com)')).toBe('Plan • ship it • docs (https://example.com)');
  });

  it('is never longer than the list shows, however long the note is', () => {
    expect(notePreview('abc'.repeat(50_000))).toHaveLength(NOTE_PREVIEW_LENGTH);
  });
});
