'use client';

import { X } from 'lucide-react';
import { Button } from '@/components/ui/Button';

interface TagManagerProps {
  tags: string[];
  tagInput: string;
  onTagInputChange: (value: string) => void;
  onAddTag: () => void;
  onRemoveTag: (tag: string) => void;
}

export function TagManager({ tags, tagInput, onTagInputChange, onAddTag, onRemoveTag }: TagManagerProps) {
  return (
    <div className="flex min-h-11 flex-wrap items-center gap-x-2">
      {tags.map((tag) => (
        <span key={tag} className="inline-flex items-center text-sm font-medium text-(--primary)">
          #{tag}
          <Button variant="ghost" size="icon-sm"
            onClick={() => onRemoveTag(tag)}
            aria-label={`Remove tag ${tag}`}
            className="md:h-6 md:w-6 hover:text-(--danger-text)"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </span>
      ))}
      <input
        type="text"
        aria-label="Add tag"
        placeholder="Add tag"
        maxLength={50}
        disabled={tags.length >= 20}
        value={tagInput}
        onChange={(event) => onTagInputChange(event.target.value)}
        onBlur={onAddTag}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing || (event.key !== 'Enter' && event.key !== ',')) return;
          event.preventDefault();
          onAddTag();
        }}
        className="h-11 md:h-8 w-28 rounded bg-transparent text-base md:text-sm text-(--text-main) placeholder-(--text-muted) focus-ring"
      />
    </div>
  );
}
