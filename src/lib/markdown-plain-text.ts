/** Markdown as a person would read it: for list snippets, .txt export and social posts. */
export function markdownToPlainText(markdown: string): string {
  // Code is set aside first so that its contents are never mistaken for formatting.
  const literals: string[] = [];
  const keep = (text: string) => `\u0000${literals.push(text) - 1}\u0000`;

  return markdown
    .replace(/^```[^\n]*\n([\s\S]*?)\n?```[ \t]*$/gm, (_match, code: string) => keep(code))
    .replace(/(`+)(.+?)\1/g, (_match, _ticks: string, code: string) => keep(code))
    .replace(/\\([\\`*_{}[\]()#+\-.!~|<>])/g, (_match, char: string) => keep(char))
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\(([^)\s]+)[^)]*\)/g, (_match, label: string, url: string) =>
      label === url ? url : `${label} (${url})`)
    .replace(/^\s*\|?(?:\s*:?-{3,}:?\s*\|)+(?:\s*:?-{3,}:?\s*)?$\n?/gm, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^>\s?/gm, '')
    .replace(/^(\s*)[-*+]\s+\[ \]\s+/gm, '$1☐ ')
    .replace(/^(\s*)[-*+]\s+\[[xX]\]\s+/gm, '$1☑ ')
    .replace(/^(\s*)[-*+]\s+/gm, '$1• ')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/(^|[^\w*])\*([^*\s](?:[^*\n]*[^*\s])?)\*(?![\w*])/g, '$1$2')
    .replace(/(^|[^\w])_([^_\s](?:[^_\n]*[^_\s])?)_(?!\w)/g, '$1$2')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\u0000(\d+)\u0000/g, (_match, index: string) => literals[Number(index)])
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
