import { markdownToPlainText } from './markdown-plain-text';

export interface ReadingMetrics {
  words: number;
  characters: number;
  readingTimeMinutes: number;
}

/**
 * Calculates word count, character count, and estimated reading time.
 */
export function calculateReadingMetrics(content: string): ReadingMetrics {
  const characters = content.length;
  const trimmed = content.trim();
  const words = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
  const readingTimeMinutes = Math.max(1, Math.ceil(words / 200));

  return {
    words,
    characters,
    readingTimeMinutes,
  };
}

/**
 * Downloads a note as a file (.md or .txt).
 */
export function downloadNoteFile(
  title: string,
  content: string,
  format: 'markdown' | 'text' = 'markdown'
): void {
  if (typeof window === 'undefined') return;

  const extension = format === 'markdown' ? 'md' : 'txt';
  const mimeType = format === 'markdown' ? 'text/markdown' : 'text/plain';

  // Sanitize filename
  const cleanTitle = (title.trim() || 'Untitled Note')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '_')
    .replace(/_+/g, '_');
  const filename = `${cleanTitle}.${extension}`;

  const blob = new Blob([format === 'markdown' ? content : markdownToPlainText(content)], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
