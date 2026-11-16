import type { ReactNode } from 'react';
import { cn, STATUS_LABEL, STATUS_TONE, type Tone } from '@/lib/utils';

const tones: Record<Tone, string> = {
  ok: 'bg-ok-soft text-ok',
  info: 'bg-info-soft text-info',
  warn: 'bg-warn-soft text-warn',
  danger: 'bg-danger-soft text-danger',
  neutral: 'bg-surface-2 text-muted',
  accent: 'bg-accent-soft text-accent',
};
const dots: Record<Tone, string> = {
  ok: 'bg-ok text-ok',
  info: 'bg-info text-info',
  warn: 'bg-warn text-warn',
  danger: 'bg-danger text-danger',
  neutral: 'bg-faint text-faint',
  accent: 'bg-accent text-accent',
};

export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cn('inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-[4px] px-1.5 text-[11.5px] font-medium', tones[tone], className)}>{children}</span>;
}

export function Dot({ tone = 'neutral', pulse, className }: { tone?: Tone; pulse?: boolean; className?: string }) {
  return <span className={cn('inline-block size-[7px] shrink-0 rounded-full', dots[tone], pulse && 'animate-pulse-dot', className)} />;
}

/** Status pill driven by the shared status vocabulary. */
export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const tone = STATUS_TONE[status] ?? 'neutral';
  return (
    <Badge tone={tone} className={className}>
      <Dot tone={tone} pulse={status === 'in_use' || status === 'checked_in'} className="size-1.5" />
      {STATUS_LABEL[status] ?? status.replace(/_/g, ' ')}
    </Badge>
  );
}

/** Specimen-label tag: monospace, hairline border, notched corner. For codes and asset tags. */
export function Specimen({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        'relative inline-flex h-5 items-center whitespace-nowrap rounded-[3px] border border-line-2 bg-surface pl-1.5 pr-2 font-mono text-[11.5px] tracking-tight text-ink-2',
        "after:absolute after:right-0 after:top-0 after:size-1.5 after:border-b after:border-l after:border-line-2 after:bg-paper after:content-['']",
        className,
      )}
    >
      {children}
    </span>
  );
}

export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return <kbd className={cn('inline-grid h-[18px] min-w-[18px] place-items-center rounded-[4px] border border-line-2 bg-surface px-1 font-mono text-[10.5px] text-muted', className)}>{children}</kbd>;
}
