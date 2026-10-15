/**
 * Bidirectional serializer between clean Markdown and visual rich-text HTML for the editor.
 * Guarantees that notes remain 100% standard Markdown in SQLite and local storage.
 */

/**
 * Converts Markdown string into styled HTML for the contenteditable canvas.
 */
export function markdownToHtml(markdown: string): string {
  if (!markdown) return '';

  const lines = markdown.split(/\r?\n/);
  const htmlParts: string[] = [];
  let inCodeBlock = false;
  let codeBuffer: string[] = [];
  let inUl = false;
  let inOl = false;
  let inBlockquote = false;

  const closeOpenListsAndBlocks = () => {
    if (inUl) {
      htmlParts.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      htmlParts.push('</ol>');
      inOl = false;
    }
    if (inBlockquote) {
      htmlParts.push('</blockquote>');
      inBlockquote = false;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Code block fences (```)
    if (line.trim().startsWith('```')) {
      if (inCodeBlock) {
        htmlParts.push(`<pre><code>${escapeHtml(codeBuffer.join('\n'))}</code></pre>`);
        codeBuffer = [];
        inCodeBlock = false;
      } else {
        closeOpenListsAndBlocks();
        inCodeBlock = true;
        codeBuffer = [];
      }
      continue;
    }

    if (inCodeBlock) {
      codeBuffer.push(line);
      continue;
    }

    // Headings (#, ##, ###)
    const h1Match = line.match(/^#\s+(.*)$/);
    if (h1Match) {
      closeOpenListsAndBlocks();
      htmlParts.push(`<h1>${formatInline(h1Match[1])}</h1>`);
      continue;
    }

    const h2Match = line.match(/^##\s+(.*)$/);
    if (h2Match) {
      closeOpenListsAndBlocks();
      htmlParts.push(`<h2>${formatInline(h2Match[1])}</h2>`);
      continue;
    }

    const h3Match = line.match(/^###\s+(.*)$/);
    if (h3Match) {
      closeOpenListsAndBlocks();
      htmlParts.push(`<h3>${formatInline(h3Match[1])}</h3>`);
      continue;
    }

    // Blockquote
    const bqMatch = line.match(/^>\s*(.*)$/);
    if (bqMatch) {
      if (!inBlockquote) {
        closeOpenListsAndBlocks();
        htmlParts.push('<blockquote>');
        inBlockquote = true;
      }
      htmlParts.push(`<p>${formatInline(bqMatch[1])}</p>`);
      continue;
    } else if (inBlockquote) {
      htmlParts.push('</blockquote>');
      inBlockquote = false;
    }

    // Task list (- [ ] or - [x])
    const taskMatch = line.match(/^-\s+\[([ xX])\]\s+(.*)$/);
    if (taskMatch) {
      if (!inUl) {
        closeOpenListsAndBlocks();
        htmlParts.push('<ul class="task-list">');
        inUl = true;
      }
      const isChecked = taskMatch[1].toLowerCase() === 'x';
      htmlParts.push(
        `<li data-task="true"><input type="checkbox" ${isChecked ? 'checked' : ''} /> <span>${formatInline(taskMatch[2])}</span></li>`
      );
      continue;
    }

    // Unordered list item (- or *)
    const ulMatch = line.match(/^[-*]\s+(.*)$/);
    if (ulMatch) {
      if (!inUl) {
        closeOpenListsAndBlocks();
        htmlParts.push('<ul>');
        inUl = true;
      }
      htmlParts.push(`<li>${formatInline(ulMatch[1])}</li>`);
      continue;
    }

    // Ordered list item (1. )
    const olMatch = line.match(/^\d+\.\s+(.*)$/);
    if (olMatch) {
      if (!inOl) {
        closeOpenListsAndBlocks();
        htmlParts.push('<ol>');
        inOl = true;
      }
      htmlParts.push(`<li>${formatInline(olMatch[1])}</li>`);
      continue;
    }

    // Close any lists if regular text
    closeOpenListsAndBlocks();

    if (!line.trim()) {
      htmlParts.push('<p><br></p>');
    } else {
      htmlParts.push(`<p>${formatInline(line)}</p>`);
    }
  }

  if (inCodeBlock) {
    htmlParts.push(`<pre><code>${escapeHtml(codeBuffer.join('\n'))}</code></pre>`);
  }
  closeOpenListsAndBlocks();

  return htmlParts.join('');
}

/**
 * Formats inline Markdown patterns (bold, italic, code, links).
 */
function formatInline(text: string): string {
  if (!text) return '';

  let out = escapeHtml(text);

  // Bold: **text**
  out = out.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

  // Italic: *text* (excluding already formatted bold)
  out = out.replace(/(^|[^*])\*([^*]+?)\*(?!\*)/g, '$1<em>$2</em>');

  // Inline code: `code`
  out = out.replace(/`([^`]+?)`/g, '<code>$1</code>');

  // Links: [label](url)
  out = out.replace(/\[([^\]]+?)\]\(([^)]+?)\)/g, '<a href="$2">$1</a>');

  return out;
}

/**
 * Safely escapes raw HTML special characters.
 */
function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Converts rich visual HTML from contenteditable canvas back to clean Markdown.
 */
export function htmlToMarkdown(html: string): string {
  if (!html) return '';
  if (typeof window === 'undefined') {
    return stripHtmlToPlainMarkdownFallback(html);
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${html}</div>`, 'text/html');
  const root = doc.body.firstElementChild || doc.body;

  return nodeToMarkdown(root).trim();
}

function nodeToMarkdown(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent || '';
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return '';
  }

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();

  switch (tag) {
    case 'h1': {
      const text = childrenToMarkdown(el).trim();
      return text ? `# ${text}\n\n` : '';
    }
    case 'h2': {
      const text = childrenToMarkdown(el).trim();
      return text ? `## ${text}\n\n` : '';
    }
    case 'h3':
    case 'h4':
    case 'h5':
    case 'h6': {
      const text = childrenToMarkdown(el).trim();
      return text ? `### ${text}\n\n` : '';
    }
    case 'strong':
    case 'b': {
      const text = childrenToMarkdown(el);
      return text.trim() ? `**${text.trim()}**` : '';
    }
    case 'em':
    case 'i': {
      const text = childrenToMarkdown(el);
      return text.trim() ? `*${text.trim()}*` : '';
    }
    case 'code': {
      if (el.parentElement?.tagName.toLowerCase() === 'pre') {
        return el.textContent || '';
      }
      const text = el.textContent || '';
      return text.trim() ? `\`${text.trim()}\`` : '';
    }
    case 'pre': {
      const code = el.querySelector('code')?.textContent ?? el.textContent ?? '';
      return `\`\`\`\n${code.trim()}\n\`\`\`\n\n`;
    }
    case 'blockquote': {
      const inner = childrenToMarkdown(el).trim();
      return inner
        .split('\n')
        .map((l) => `> ${l}`)
        .join('\n') + '\n\n';
    }
    case 'ul': {
      let items = '';
      Array.from(el.children).forEach((child) => {
        if (child.tagName.toLowerCase() === 'li') {
          const isTask = child.getAttribute('data-task') === 'true' || child.querySelector('input[type="checkbox"]');
          const checkbox = child.querySelector('input[type="checkbox"]') as HTMLInputElement | null;
          const labelEl = child.querySelector('span');
          const contentText = labelEl ? childrenToMarkdown(labelEl) : childrenToMarkdown(child);
          const cleanText = contentText.replace(/^\[[ xX]\]\s*/, '').trim();

          if (isTask && checkbox) {
            items += `- [${checkbox.checked ? 'x' : ' '}] ${cleanText}\n`;
          } else {
            items += `- ${cleanText}\n`;
          }
        }
      });
      return items + '\n';
    }
    case 'ol': {
      let items = '';
      let index = 1;
      Array.from(el.children).forEach((child) => {
        if (child.tagName.toLowerCase() === 'li') {
          items += `${index++}. ${childrenToMarkdown(child).trim()}\n`;
        }
      });
      return items + '\n';
    }
    case 'a': {
      const href = el.getAttribute('href') || '';
      const text = childrenToMarkdown(el).trim() || href;
      return href ? `[${text}](${href})` : text;
    }
    case 'p':
    case 'div': {
      const content = childrenToMarkdown(el).trim();
      return content ? `${content}\n\n` : '';
    }
    case 'br': {
      return '\n';
    }
    default:
      return childrenToMarkdown(el);
  }
}

function childrenToMarkdown(parent: Element | HTMLElement): string {
  let out = '';
  parent.childNodes.forEach((child) => {
    out += nodeToMarkdown(child);
  });
  return out;
}

/**
 * Fallback parser for SSR / non-DOM environments
 */
function stripHtmlToPlainMarkdownFallback(html: string): string {
  return html
    .replace(/<h1>(.*?)<\/h1>/gi, '# $1\n\n')
    .replace(/<h2>(.*?)<\/h2>/gi, '## $1\n\n')
    .replace(/<h3>(.*?)<\/h3>/gi, '### $1\n\n')
    .replace(/<strong>(.*?)<\/strong>/gi, '**$1**')
    .replace(/<b>(.*?)<\/b>/gi, '**$1**')
    .replace(/<em>(.*?)<\/em>/gi, '*$1*')
    .replace(/<i>(.*?)<\/i>/gi, '*$1*')
    .replace(/<code>(.*?)<\/code>/gi, '`$1`')
    .replace(/<p><br><\/p>/gi, '\n\n')
    .replace(/<p>(.*?)<\/p>/gi, '$1\n\n')
    .replace(/<[^>]+>/g, '')
    .trim();
}
