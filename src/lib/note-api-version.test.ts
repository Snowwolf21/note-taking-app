import { describe, it, expect } from 'vitest';
import {
  addV2Fields,
  formatNoteV2,
  formatNotesCollectionV2,
  formatV2NoteResponse,
} from './note-api-version';

describe('Note API Versioning', () => {
  const sampleNote = {
    id: 'note-1',
    title: 'Test Note',
    content: 'Sample text',
    updatedAt: '2026-08-15T12:00:00.000Z',
  };

  it('injects formattedDate and apiVersion v2 into a single note', () => {
    const formatted = formatNoteV2(sampleNote);
    expect(formatted.apiVersion).toBe('v2');
    expect(formatted.formattedDate).toBeDefined();
    expect(typeof formatted.formattedDate).toBe('string');
    expect(formatted.title).toBe('Test Note');
  });

  it('formats collection of notes with v2 fields', () => {
    const collection = [sampleNote, { ...sampleNote, id: 'note-2', title: 'Note 2' }];
    const formatted = formatNotesCollectionV2(collection);
    expect(formatted).toHaveLength(2);
    expect(formatted[0].apiVersion).toBe('v2');
    expect(formatted[1].apiVersion).toBe('v2');
  });

  it('formats V2 Response for single note', async () => {
    const rawResponse = Response.json({ note: sampleNote }, { status: 200 });
    const v2Response = await formatV2NoteResponse(rawResponse, 'single');

    expect(v2Response.status).toBe(200);
    const data = await v2Response.json();
    expect(data.note.apiVersion).toBe('v2');
    expect(data.note.formattedDate).toBeDefined();
  });

  it('passes through non-200 error responses untouched', async () => {
    const errorResponse = Response.json({ error: 'Not found' }, { status: 404 });
    const formatted = await formatV2NoteResponse(errorResponse, 'single');
    expect(formatted.status).toBe(404);
    const data = await formatted.json();
    expect(data.error).toBe('Not found');
  });
});
