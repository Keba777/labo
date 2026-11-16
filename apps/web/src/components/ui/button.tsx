'use client';
import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

type Variant = 'primary' | 'secondary' | 'ghost' | 'accent' | 'danger' | 'link';
type Size = 'sm' | 'md' | 'lg' | 'icon';

const variants: Record<Variant, string> = {
  primary: 'bg-ink text-paper hover:bg-ink-2 disabled:bg-ink/40',
  accent: 'bg-accent text-white hover:brightness-110 disabled:opacity-50',
  secondary: 'bg-surface text-ink border border-line-2 hover:bg-surface-2 hover:border-faint/60 disabled:opacity-50',
  ghost: 'text-ink-2 hover:bg-surface-2 hover:text-ink disabled:opacity-40',
  danger: 'bg-surface text-danger border border-line-2 hover:bg-danger-soft hover:border-danger/40 disabled:opacity-50',
  link: 'text-ink underline decoration-line-2 underline-offset-4 hover:decoration-accent px-0 h-auto',
};

const sizes: Record<Size, string> = {
  sm: 'h-7 px-2.5 text-[13px] gap-1.5',
  md: 'h-8.5 px-3.5 text-[13.5px] gap-2',
  lg: 'h-10 px-4 text-[14px] gap-2',
  icon: 'size-8 justify-center',
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className, variant = 'secondary', size = 'md', loading, disabled, children, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={cn(
        'relative inline-flex select-none items-center whitespace-nowrap rounded-md font-medium transition-[background,border,color,transform] duration-150 active:translate-y-px disabled:cursor-not-allowed',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    >
      {loading && (
        <span className="absolute inset-0 grid place-items-center">
          <span className="size-3.5 animate-spin rounded-full border-[1.5px] border-current border-r-transparent" />
        </span>
      )}
      <span className={cn('inline-flex items-center gap-[inherit]', loading && 'invisible')}>{children}</span>
    </button>
  );
});
