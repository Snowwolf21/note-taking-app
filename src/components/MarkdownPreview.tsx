'use client';

import React, { memo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeSanitize, { defaultSchema } from 'rehype-sanitize';

interface MarkdownPreviewProps {
  content: string;
  className?: string;
}

// Custom sanitizer schema allowing GitHub Flavored Markdown attributes like task list checkboxes
const markdownSanitizeSchema = {
  ...defaultSchema,
  attributes: {
    ...defaultSchema.attributes,
    input: [
      ...(defaultSchema.attributes?.input || []),
      ['type', 'checkbox'],
      ['disabled', ''],
      ['checked', ''],
    ],
  },
};

export const MarkdownPreview = memo(function MarkdownPreview({
  content,
  className = '',
}: MarkdownPreviewProps) {
  if (!content || !content.trim()) {
    return (
      <div className="w-full min-h-90 p-6 bg-(--bg-surface) border border-(--border-color) rounded-2xl flex items-center justify-center">
        <p className="text-(--text-muted) italic text-sm">No content written yet.</p>
      </div>
    );
  }

  return (
    <div
      className={`w-full min-h-90 p-6 bg-(--bg-surface) border border-(--border-color) rounded-2xl text-sm leading-relaxed text-(--text-main) space-y-4 overflow-x-auto ${className}`}
      style={{ fontFamily: 'var(--font-family-active)' }}
    >
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeSanitize, markdownSanitizeSchema]]}
        components={{
          h1: ({ children }) => (
            <h1 className="text-2xl font-extrabold text-(--text-main) pb-2 border-b border-(--border-color) mt-6 first:mt-0">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-xl font-bold text-(--text-main) pb-1 border-b border-(--border-color)/50 mt-5 first:mt-0">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-lg font-bold text-(--text-main) mt-4 first:mt-0">
              {children}
            </h3>
          ),
          h4: ({ children }) => (
            <h4 className="text-base font-semibold text-(--text-main) mt-3 first:mt-0">
              {children}
            </h4>
          ),
          p: ({ children }) => (
            <p className="leading-relaxed whitespace-pre-wrap">{children}</p>
          ),
          ul: ({ children }) => (
            <ul className="list-disc list-inside space-y-1.5 pl-2">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal list-inside space-y-1.5 pl-2">{children}</ol>
          ),
          li: ({ children, className }) => (
            <li className={`leading-relaxed ${className || ''}`}>{children}</li>
          ),
          blockquote: ({ children }) => (
            <blockquote className="border-l-4 border-(--primary) pl-4 italic text-(--text-muted) my-3 bg-(--primary)/5 py-1 rounded-r-lg">
              {children}
            </blockquote>
          ),
          table: ({ children }) => (
            <div className="overflow-x-auto my-4 border border-(--border-color) rounded-xl">
              <table className="w-full text-left text-xs border-collapse">
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-(--bg-surface) border-b border-(--border-color) font-semibold text-(--text-main)">
              {children}
            </thead>
          ),
          tbody: ({ children }) => (
            <tbody className="divide-y divide-(--border-color)/40">{children}</tbody>
          ),
          tr: ({ children }) => <tr className="hover:bg-(--primary)/5 transition-colors">{children}</tr>,
          th: ({ children }) => <th className="p-3 font-bold">{children}</th>,
          td: ({ children }) => <td className="p-3">{children}</td>,
          code: ({ inline, className, children, ...props }: any) => {
            if (inline) {
              return (
                <code
                  className="px-1.5 py-0.5 rounded-md bg-(--primary)/10 text-(--primary) font-mono text-xs border border-(--primary)/20"
                  {...props}
                >
                  {children}
                </code>
              );
            }
            return (
              <div className="my-4 rounded-xl overflow-hidden border border-(--border-color) bg-black/40">
                <pre className="p-4 overflow-x-auto font-mono text-xs leading-normal">
                  <code className={className} {...props}>
                    {children}
                  </code>
                </pre>
              </div>
            );
          },
          hr: () => <hr className="my-6 border-(--border-color)" />,
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="text-(--primary) underline underline-offset-2 hover:opacity-80 transition-opacity"
            >
              {children}
            </a>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
});
