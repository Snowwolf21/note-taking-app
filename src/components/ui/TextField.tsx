'use client';

import { useId, type InputHTMLAttributes, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'onChange'> {
  label: string;
  icon: LucideIcon;
  error?: string;
  /** Shown on the label's line, such as a "Forgot password?" button. */
  labelAction?: ReactNode;
  onValueChange: (value: string) => void;
}

/** An input whose label and error are always connected to it. */
export function TextField({ label, icon: Icon, error, labelAction, onValueChange, className, ...props }: TextFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm font-semibold text-(--text-main)">{label}</label>
        {labelAction}
      </div>
      <div className="relative">
        <Icon className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-(--text-muted)" aria-hidden="true" />
        {/* 16px text: iOS zooms the page when a smaller input gets focus. */}
        <input
          {...props}
          id={id}
          onChange={(event) => onValueChange(event.target.value)}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          className={cn(
            'min-h-11 w-full rounded-xl border bg-(--bg-card) py-2 pl-10 pr-3.5 text-base text-(--text-main) placeholder-(--text-muted)/60 focus-ring',
            error ? 'border-(--danger-text)' : 'border-(--border-color)',
            className,
          )}
        />
      </div>
      {error && <p id={errorId} role="alert" className="text-xs leading-relaxed text-(--danger-text)">{error}</p>}
    </div>
  );
}
