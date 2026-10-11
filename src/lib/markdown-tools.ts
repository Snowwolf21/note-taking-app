export type MarkdownAction =
  | 'bold'
  | 'italic'
  | 'h1'
  | 'h2'
  | 'h3'
  | 'bullet'
  | 'check'
  | 'code'
  | 'quote'
  | 'link';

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
 * Applies Markdown formatting to a HTMLTextAreaElement while preserving selection and cursor position.
 * Returns the updated full text content.
 */
export function applyMarkdownAction(
  textarea: HTMLTextAreaElement,
  action: MarkdownAction
): string {
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const text = textarea.value;
  const selectedText = text.substring(start, end);

  let replacement = '';
  let cursorOffset = 0;

  switch (action) {
    case 'bold': {
      const placeholder = selectedText || 'bold text';
      replacement = `**${placeholder}**`;
      cursorOffset = selectedText ? replacement.length : 2 + placeholder.length;
      break;
    }
    case 'italic': {
      const placeholder = selectedText || 'italic text';
      replacement = `*${placeholder}*`;
      cursorOffset = selectedText ? replacement.length : 1 + placeholder.length;
      break;
    }
    case 'h1': {
      replacement = selectedText ? `# ${selectedText}` : '# Heading 1\n';
      cursorOffset = replacement.length;
      break;
    }
    case 'h2': {
      replacement = selectedText ? `## ${selectedText}` : '## Heading 2\n';
      cursorOffset = replacement.length;
      break;
    }
    case 'h3': {
      replacement = selectedText ? `### ${selectedText}` : '### Heading 3\n';
      cursorOffset = replacement.length;
      break;
    }
    case 'bullet': {
      const placeholder = selectedText || 'List item';
      replacement = `- ${placeholder}\n`;
      cursorOffset = replacement.length;
      break;
    }
    case 'check': {
      const placeholder = selectedText || 'Task item';
      replacement = `- [ ] ${placeholder}\n`;
      cursorOffset = replacement.length;
      break;
    }
    case 'quote': {
      const placeholder = selectedText || 'Blockquote';
      replacement = `> ${placeholder}\n`;
      cursorOffset = replacement.length;
      break;
    }
    case 'code': {
      if (selectedText.includes('\n')) {
        replacement = `\`\`\`\n${selectedText || '// code here'}\n\`\`\`\n`;
      } else {
        const placeholder = selectedText || 'code';
        replacement = `\`${placeholder}\``;
      }
      cursorOffset = replacement.length;
      break;
    }
    case 'link': {
      const label = selectedText || 'link text';
      replacement = `[${label}](https://example.com)`;
      cursorOffset = replacement.length;
      break;
    }
  }

  const newText = text.substring(0, start) + replacement + text.substring(end);

  // Update textarea value directly and trigger React input event
  textarea.value = newText;
  textarea.setSelectionRange(start + cursorOffset, start + cursorOffset);
  textarea.focus();

  // Dispatch synthetic event so React state listener updates
  const event = new Event('input', { bubbles: true });
  textarea.dispatchEvent(event);

  return newText;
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

  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
