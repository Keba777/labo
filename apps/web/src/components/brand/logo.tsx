import { cn } from '@/lib/utils';

/**
 * The Labo mark: an Erlenmeyer flask whose straight left wall and base
 * form a capital "L". The signal-orange fill is the sample — the one thing
 * the system exists to keep track of.
 */
export function LogoMark({ className, title = 'Labo' }: { className?: string; title?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('size-7 shrink-0', className)} role="img" aria-label={title}>
      <rect width="32" height="32" rx="7" fill="var(--ink)" />
      <path d="M10 6.5h7.5v6.2l6.9 11.6a1 1 0 0 1-.86 1.5H10Z" fill="none" stroke="var(--paper)" strokeWidth="2.1" strokeLinejoin="round" />
      <path d="M10 19.2h11.1l3.3 5.1a1 1 0 0 1-.86 1.5H10Z" fill="var(--accent)" />
      <path d="M8.6 6.5h10.3" stroke="var(--paper)" strokeWidth="2.1" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn('inline-flex items-center gap-2 text-ink', className)}>
      <LogoMark />
      {!compact && <span className="font-serif text-[26px] leading-none tracking-[-0.01em]">Labo</span>}
    </span>
  );
}
