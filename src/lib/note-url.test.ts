import { describe, expect, it } from 'vitest';
import { buildNoteUrl, parseNoteLocation, type NoteLocation } from './note-url';

const base: NoteLocation = { view: 'all', noteId: null, isNew: false, tag: null, search: '' };

describe('note URLs', () => {
  it.each<[string, NoteLocation]>([
    ['/notes', base],
    ['/notes/new', { ...base, isNew: true }],
    ['/archived/a1', { ...base, view: 'archived', noteId: 'a1' }],
    ['/trash/a1', { ...base, view: 'trash', noteId: 'a1' }],
    ['/drafts?tag=Work&search=two+words+', { ...base, view: 'drafts', tag: 'Work', search: 'two words ' }],
  ])('%s round-trips', (url, location) => {
    const parsed = new URL(url, 'http://localhost');
    expect(parseNoteLocation(parsed.pathname, parsed.searchParams)).toEqual(location);
    expect(buildNoteUrl(location)).toBe(url);
  });
});
