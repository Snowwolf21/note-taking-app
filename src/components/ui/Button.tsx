'use client';

import React, { forwardRef } from 'react';
import { LoaderCircle } from 'lucide-react';
import { cn } from '@/lib/utils';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'outline'
  | 'ghost'
  | 'danger'
  | 'link';

export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon-sm' | 'icon-md';

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
  fullWidth?: boolean;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    'bg-(--primary) text-(--primary-contrast) hover:opacity-90 shadow-sm border border-transparent',
  secondary:
    'bg-(--bg-card) text-(--text-main) border border-(--border-color) hover:bg-(--bg-surface-hover) hover:border-(--border-color-hover) shadow-xs',
  outline:
    'bg-transparent text-(--text-main) border border-(--border-color) hover:bg-(--bg-surface-hover)',
  ghost:
    'bg-transparent text-(--text-muted) hover:text-(--text-main) hover:bg-(--bg-surface-hover) border border-transparent',
  danger:
    'bg-red-600 hover:bg-red-700 text-white shadow-sm border border-transparent',
  link:
    'bg-transparent text-(--primary) hover:underline p-0 border-0 h-auto font-medium active:scale-100 hover:scale-100',
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: 'px-2.5 py-1 text-xs rounded-lg gap-1.5',
  md: 'px-4 py-2 text-sm rounded-xl gap-2',
  lg: 'px-5 py-2.5 text-base rounded-xl gap-2.5',
  'icon-sm': 'p-1.5 text-xs rounded-lg justify-center',
  'icon-md': 'p-2 text-sm rounded-xl justify-center',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      type = 'button',
      variant = 'primary',
      size = 'md',
      isLoading = false,
      leftIcon,
      rightIcon,
      fullWidth = false,
      disabled,
      className,
      children,
      ...props
    },
    ref,
  ) {
    const isInteractive = variant !== 'link';

    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || isLoading}
        aria-busy={isLoading ? 'true' : undefined}
        className={cn(
          'inline-flex items-center justify-center font-semibold select-none transition-all',
          'focus-ring',
          isInteractive && 'btn-interactive',
          variantStyles[variant],
          sizeStyles[size],
          fullWidth && 'w-full',
          (disabled || isLoading) && 'opacity-50 cursor-not-allowed pointer-events-none',
          className,
        )}
        {...props}
      >
        {isLoading ? (
          <LoaderCircle
            className={cn(
              'animate-spin shrink-0',
              size === 'sm' || size === 'icon-sm' ? 'w-3.5 h-3.5' : 'w-4 h-4',
            )}
            aria-hidden="true"
          />
        ) : (
          leftIcon
        )}
        {children}
        {!isLoading && rightIcon}
      </button>
    );
  },
);

Button.displayName = 'Button';
