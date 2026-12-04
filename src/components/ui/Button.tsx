// No 'use client': server pages such as not-found call buttonClassName().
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
    'bg-(--primary) text-(--primary-contrast) hover:bg-(--primary-hover) shadow-sm border border-transparent',
  secondary:
    'bg-(--bg-card) text-(--text-main) border border-(--border-color) hover:bg-(--bg-surface-hover) shadow-xs',
  outline:
    'bg-transparent text-(--text-main) border border-(--border-color) hover:bg-(--bg-surface-hover)',
  ghost:
    'bg-transparent text-(--text-muted) hover:text-(--text-main) hover:bg-(--bg-surface-hover) border border-transparent',
  danger:
    'bg-red-600 hover:bg-red-700 text-white shadow-sm border border-transparent',
  link:
    'bg-transparent text-(--primary) hover:underline px-0 border-0 active:scale-100 hover:scale-100',
};

/** Every size is at least 44px on phones. */
const sizeStyles: Record<ButtonSize, string> = {
  sm: 'min-h-11 md:min-h-8 px-2.5 py-1 text-xs rounded-lg gap-1.5',
  md: 'min-h-11 md:min-h-10 px-4 py-2 text-sm rounded-xl gap-2',
  lg: 'min-h-12 px-5 py-2.5 text-base rounded-xl gap-2.5',
  'icon-sm': 'h-11 w-11 md:h-8 md:w-8 shrink-0 text-xs rounded-lg justify-center',
  'icon-md': 'h-11 w-11 md:h-10 md:w-10 shrink-0 text-sm rounded-xl justify-center',
};

/** For links that should look like a button. */
export function buttonClassName({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className,
}: Pick<ButtonProps, 'variant' | 'size' | 'fullWidth' | 'className'> = {}) {
  return cn(
    'inline-flex items-center justify-center font-semibold select-none transition-all focus-ring',
    variant !== 'link' && 'btn-interactive',
    sizeStyles[size],
    variantStyles[variant],
    fullWidth && 'w-full',
    className,
  );
}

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
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled || isLoading}
        aria-busy={isLoading ? 'true' : undefined}
        className={buttonClassName({
          variant,
          size,
          fullWidth,
          className: cn((disabled || isLoading) && 'opacity-50 cursor-not-allowed pointer-events-none', className),
        })}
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
