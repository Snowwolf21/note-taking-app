'use client';

import React, {
  forwardRef,
  useState,
  useEffect,
  useRef,
  useImperativeHandle,
} from 'react';
import { Search, X } from 'lucide-react';
import { Button } from './Button';

export interface SearchInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  debounceMs?: number;
  enableSlashShortcut?: boolean;
  onNavigateDown?: () => void;
  onEscape?: () => void;
  containerClassName?: string;
}

export const SearchInput = forwardRef<HTMLInputElement, SearchInputProps>(
  function SearchInput(
    {
      value,
      onChange,
      placeholder = 'Search... (/)',
      debounceMs = 300,
      enableSlashShortcut = true,
      onNavigateDown,
      onEscape,
      containerClassName = '',
      className = '',
      ...inputProps
    },
    ref,
  ) {
    const internalInputRef = useRef<HTMLInputElement>(null);
    useImperativeHandle(ref, () => internalInputRef.current as HTMLInputElement);

    const [localValue, setLocalValue] = useState(value);

    // Adopt external changes, but not the echo of a value this input emitted itself: by the time it
    // comes back the user may have typed more.
    const lastEmittedRef = useRef(value);
    useEffect(() => {
      if (value === lastEmittedRef.current) return;
      lastEmittedRef.current = value;
      setLocalValue(value);
    }, [value]);

    // Debounce propagation of local value changes to onChange
    useEffect(() => {
      if (debounceMs <= 0) {
        if (localValue !== lastEmittedRef.current) {
          lastEmittedRef.current = localValue;
          onChange(localValue);
        }
        return;
      }

      const timer = setTimeout(() => {
        if (localValue !== lastEmittedRef.current) {
          lastEmittedRef.current = localValue;
          onChange(localValue);
        }
      }, debounceMs);
      return () => clearTimeout(timer);
    }, [localValue, onChange, debounceMs]);

    // Keyboard shortcut `/` to focus the search input
    useEffect(() => {
      if (!enableSlashShortcut) return;

      const handleGlobalKeyDown = (e: KeyboardEvent) => {
        const isTyping = document.activeElement?.closest(
          'input, textarea, select, [contenteditable="true"]',
        );
        if (e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !isTyping) {
          e.preventDefault();
          internalInputRef.current?.focus();
        }
      };

      window.addEventListener('keydown', handleGlobalKeyDown);
      return () => window.removeEventListener('keydown', handleGlobalKeyDown);
    }, [enableSlashShortcut]);

    const handleClear = () => {
      setLocalValue('');
      lastEmittedRef.current = '';
      onChange('');
      internalInputRef.current?.focus();
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'ArrowDown') {
        if (onNavigateDown) {
          e.preventDefault();
          onNavigateDown();
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        if (localValue) {
          handleClear();
        } else {
          internalInputRef.current?.blur();
          onEscape?.();
        }
      }

      inputProps.onKeyDown?.(e);
    };

    return (
      <div className={`relative ${containerClassName}`}>
        <Search
          className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-(--text-muted) pointer-events-none"
          aria-hidden="true"
        />
        <input
          ref={internalInputRef}
          type="search"
          placeholder={placeholder}
          value={localValue}
          onChange={(e) => setLocalValue(e.target.value)}
          onKeyDown={handleKeyDown}
          className={`min-h-11 md:min-h-10 w-full pl-9 pr-12 py-2 text-base md:text-sm [&::-webkit-search-cancel-button]:hidden bg-(--bg-card) border border-(--border-color) rounded-xl text-(--text-main) placeholder-(--text-muted) focus-ring transition-colors ${className}`}
          aria-label={inputProps['aria-label'] || 'Search'}
          {...inputProps}
        />
        {Boolean(localValue) && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={handleClear}
            className="absolute right-0.5 top-1/2 -translate-y-1/2 hover:scale-100"
            aria-label="Clear search"
            title="Clear search"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </Button>
        )}
      </div>
    );
  },
);
