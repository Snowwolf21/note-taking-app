'use client';

import React from 'react';
import { Tag as TagIcon, X, Plus } from 'lucide-react';

interface TagManagerProps {
  tags: string[];
  tagInput: string;
  onTagInputChange: (value: string) => void;
  onAddTag: () => void;
  onRemoveTag: (tag: string) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
}

export function TagManager({
  tags,
  tagInput,
  onTagInputChange,
  onAddTag,
  onRemoveTag,
  onKeyDown,
}: TagManagerProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center space-x-2 text-xs font-bold text-(--text-muted) uppercase tracking-wider">
        <TagIcon className="w-3.5 h-3.5 text-(--primary)" />
        <span>Tags</span>
      </div>

      <div className="flex flex-wrap items-center gap-2 p-2 bg-(--bg-surface) border border-(--border-color) rounded-xl min-h-11">
        {tags.map((tag) => (
          <span
            key={tag}
            className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-(--primary)/15 border border-(--primary)/30 text-xs font-bold text-(--primary)"
          >
            <span>#{tag}</span>
            <button
              type="button"
              onClick={() => onRemoveTag(tag)}
              className="hover:text-red-400 btn-interactive focus-ring rounded"
              aria-label={`Remove tag ${tag}`}
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}

        <div className="flex items-center space-x-1 flex-1 min-w-35">
          <input
            type="text"
            placeholder="Add tag (Press Enter)..."
            value={tagInput}
            onChange={(e) => onTagInputChange(e.target.value)}
            onKeyDown={onKeyDown}
            className="w-full text-xs bg-transparent text-(--text-main) placeholder-(--text-muted) focus:outline-none px-2 py-1"
          />
          {tagInput.trim() && (
            <button
              type="button"
              onClick={onAddTag}
              className="p-1 text-(--primary) hover:bg-(--primary)/10 rounded btn-interactive focus-ring"
              title="Add tag"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
