'use client';

import React, {
  forwardRef,
  useState,
  useEffect,
  useRef,
  useImperativeHandle,
} from 'react';
import { Search, X } from 'lucide-react';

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

    // Synchronize local input state with external value changes
    useEffect(() => {
      setLocalValue(value);
    }, [value]);

    // Debounce propagation of local value changes to onChange
    useEffect(() => {
      if (debounceMs <= 0) {
        if (localValue !== value) {
          onChange(localValue);
        }
        return;
      }

      const timer = setTimeout(() => {
        if (localValue !== value) {
          onChange(localValue);
        }
      }, debounceMs);
      return () => clearTimeout(timer);
    }, [localValue, value, onChange, debounceMs]);

    // Keyboard shortcut `/` to focus the search input
    useEffect(() => {
      if (!enableSlashShortcut) return;

      const handleGlobalKeyDown = (e: KeyboardEvent) => {
        if (
          e.key === '/' &&
          document.activeElement?.tagName !== 'INPUT' &&
          document.activeElement?.tagName !== 'TEXTAREA'
        ) {
          e.preventDefault();
          internalInputRef.current?.focus();
        }
      };

      window.addEventListener('keydown', handleGlobalKeyDown);
      return () => window.removeEventListener('keydown', handleGlobalKeyDown);
    }, [enableSlashShortcut]);

    const handleClear = () => {
      setLocalValue('');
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
          className="w-4 h-4 absolute left-3 top-3 text-(--text-muted) pointer-events-none"
          aria-hidden="true"
        />
        <input
          ref={internalInputRef}
          type="search"
          placeholder={placeholder}
          value={localValue}
          onChange={(e) => setLocalValue(e.target.value)}
          onKeyDown={handleKeyDown}
          className={`w-full pl-9 pr-8 py-2 text-sm bg-(--bg-card) border border-(--border-color) rounded-xl text-(--text-main) placeholder-(--text-muted) focus-ring transition-colors ${className}`}
          aria-label={inputProps['aria-label'] || 'Search'}
          {...inputProps}
        />
        {Boolean(localValue) && (
          <button
            type="button"
            onClick={handleClear}
            className="absolute right-2.5 top-2.5 p-0.5 rounded-md text-(--text-muted) hover:text-(--text-main) hover:bg-(--bg-surface-hover) btn-interactive focus-ring"
            aria-label="Clear search"
            title="Clear search"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    );
  },
);
