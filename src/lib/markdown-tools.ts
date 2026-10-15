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
 * Intelligently toggles formatting on/off to avoid nesting or iterating asterisks and hash signs.
 * Returns the updated full text content.
 */

export function applyMarkdownAction(
  textarea: HTMLTextAreaElement,
  action: MarkdownAction
): string {
  const text = textarea.value;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const selectedText = text.slice(start, end);

  let replaceStart = start;
  let replaceEnd = end;
  let replacement = "";
  let cursorStart = start;
  let cursorEnd = end;

  // Find the complete line or lines affected by a block action.
  const getLineRange = () => {
    const lineStart = text.lastIndexOf("\n", start - 1) + 1;

    let lineEnd =
      text.indexOf("\n", end > start ? end - 1 : start);

    if (lineEnd === -1) {
      lineEnd = text.length;
    }

    return { lineStart, lineEnd };
  };

  const replaceSelectedLines = (
    transform: (line: string) => string
  ) => {
    const { lineStart, lineEnd } = getLineRange();
    const lines = text.slice(lineStart, lineEnd).split("\n");

    replaceStart = lineStart;
    replaceEnd = lineEnd;

    replacement = lines.map(transform).join("\n");

    cursorStart = replaceStart + replacement.length;
    cursorEnd = cursorStart;
  };

  switch (action) {
    case "bold": {
      // Remove existing bold markers from the selected text.
      if (
        selectedText.startsWith("**") &&
        selectedText.endsWith("**") &&
        selectedText.length >= 4
      ) {
        replacement = selectedText.slice(2, -2);
        cursorStart = start;
        cursorEnd = start + replacement.length;
      } else if (
        start >= 2 &&
        text.slice(start - 2, start) === "**" &&
        text.slice(end, end + 2) === "**"
      ) {
        replaceStart = start - 2;
        replaceEnd = end + 2;
        replacement = selectedText;
        cursorStart = replaceStart;
        cursorEnd = cursorStart + replacement.length;
      } else {
        const placeholder = selectedText || "bold text";
        replacement = `**${placeholder}**`;

        cursorStart = start + 2;
        cursorEnd = cursorStart + placeholder.length;
      }
      break;
    }

    case "italic": {
      const isWrappedInSingleAsterisks =
        selectedText.length >= 3 &&
        selectedText.startsWith("*") &&
        selectedText.endsWith("*") &&
        !selectedText.startsWith("**") &&
        !selectedText.endsWith("**");

      if (isWrappedInSingleAsterisks) {
        replacement = selectedText.slice(1, -1);
        cursorStart = start;
        cursorEnd = start + replacement.length;
      } else if (
        start >= 1 &&
        end < text.length &&
        text[start - 1] === "*" &&
        text[start - 2] !== "*" &&
        text[end] === "*" &&
        text[end + 1] !== "*"
      ) {
        replaceStart = start - 1;
        replaceEnd = end + 1;
        replacement = selectedText;
        cursorStart = replaceStart;
        cursorEnd = cursorStart + replacement.length;
      } else {
        const placeholder = selectedText || "italic text";
        replacement = `*${placeholder}*`;

        cursorStart = start + 1;
        cursorEnd = cursorStart + placeholder.length;
      }
      break;
    }

    case "code": {
      const isFencedBlock =
        selectedText.startsWith("```\n") &&
        selectedText.endsWith("\n```");

      const isInlineCode =
        selectedText.length >= 2 &&
        selectedText.startsWith("`") &&
        selectedText.endsWith("`") &&
        !selectedText.startsWith("```");

      if (isFencedBlock) {
        replacement = selectedText.slice(4, -4);
        cursorStart = start;
        cursorEnd = start + replacement.length;
      } else if (isInlineCode) {
        replacement = selectedText.slice(1, -1);
        cursorStart = start;
        cursorEnd = start + replacement.length;
      } else if (
        start >= 1 &&
        text[start - 1] === "`" &&
        text[end] === "`"
      ) {
        replaceStart = start - 1;
        replaceEnd = end + 1;
        replacement = selectedText;
        cursorStart = replaceStart;
        cursorEnd = cursorStart + replacement.length;
      } else if (selectedText.includes("\n")) {
        const placeholder = selectedText || "code here";
        replacement = `\`\`\`\n${placeholder}\n\`\`\``;

        cursorStart = start + 4;
        cursorEnd = cursorStart + placeholder.length;
      } else {
        const placeholder = selectedText || "code";
        replacement = `\`${placeholder}\``;

        cursorStart = start + 1;
        cursorEnd = cursorStart + placeholder.length;
      }
      break;
    }

    case "h1":
    case "h2":
    case "h3": {
      const targetPrefix =
        action === "h1" ? "# " :
        action === "h2" ? "## " : "### ";

      replaceSelectedLines((line) => {
        const headingMatch = line.match(/^#{1,6}\s+/);

        if (headingMatch) {
          const content = line.slice(headingMatch[0].length);

          return headingMatch[0] === targetPrefix
            ? content
            : `${targetPrefix}${content}`;
        }

        return `${targetPrefix}${line || (
          action === "h1" ? "Heading 1" :
          action === "h2" ? "Heading 2" : "Heading 3"
        )}`;
      });
      break;
    }

    case "bullet": {
      replaceSelectedLines((line) => {
        if (/^- \[[ xX]\] /.test(line)) {
          // Convert a task item into a regular bullet.
          return `- ${line.slice(6)}`;
        }

        if (line.startsWith("- ")) {
          // Toggle off an existing bullet.
          return line.slice(2);
        }

        return `- ${line || "List item"}`;
      });
      break;
    }

    case "check": {
      replaceSelectedLines((line) => {
        if (/^- \[[ xX]\] /.test(line)) {
          // Toggle off an existing checklist marker.
          return line.slice(6);
        }

        if (line.startsWith("- ")) {
          // Convert a regular bullet into a task.
          return `- [ ] ${line.slice(2)}`;
        }

        return `- [ ] ${line || "Task item"}`;
      });
      break;
    }

    case "quote": {
      replaceSelectedLines((line) => {
        if (line.startsWith("> ")) {
          return line.slice(2);
        }

        return `> ${line || "Blockquote"}`;
      });
      break;
    }

    case "link": {
      const label = selectedText || "link text";
      const url = "https://example.com";

      replacement = `[${label}](${url})`;

      // Select the URL so the user can replace it immediately.
      cursorStart = start + label.length + 3;
      cursorEnd = cursorStart + url.length;
      break;
    }
  }

  const newText =
    text.slice(0, replaceStart) +
    replacement +
    text.slice(replaceEnd);

  // Keep the selection inside the new content.
  cursorStart = Math.min(cursorStart, newText.length);
  cursorEnd = Math.min(cursorEnd, newText.length);

  textarea.value = newText;
  textarea.focus();
  textarea.setSelectionRange(cursorStart, cursorEnd);

  return newText;
}

/**
 * Inserts text at the current cursor position in a textarea, replacing any selected text.
 * Automatically adds a leading space if inserted after a non-whitespace character without double-spacing.
 * Preserves focus and sets the cursor position immediately after the inserted text.
 * Returns the updated full text content.
 */
export function insertTextAtCursor(
  textarea: HTMLTextAreaElement,
  textToInsert: string
): string {
  const text = textarea.value;
  const start = textarea.selectionStart ?? text.length;
  const end = textarea.selectionEnd ?? text.length;

  const shouldPrefixSpace =
    start > 0 &&
    !/\s/.test(text.charAt(start - 1)) &&
    !textToInsert.startsWith(' ');

  const formattedText = shouldPrefixSpace ? ` ${textToInsert}` : textToInsert;
  const newText = text.slice(0, start) + formattedText + text.slice(end);
  const newCursorPos = start + formattedText.length;

  textarea.value = newText;
  if (typeof textarea.focus === 'function') {
    textarea.focus();
  }
  if (typeof textarea.setSelectionRange === 'function') {
    textarea.setSelectionRange(newCursorPos, newCursorPos);
  }
  if (typeof textarea.dispatchEvent === 'function' && typeof Event !== 'undefined') {
    try {
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    } catch {
      // Ignore in non-DOM/test environments if Event constructor varies
    }
  }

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
