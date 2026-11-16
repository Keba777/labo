'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import * as Tabs from '@radix-ui/react-tabs';
import { animate, motion, useInView } from 'motion/react';
import { cn, initials } from '@/lib/utils';

/** Bordered surface. No shadows — hairlines only. */
export function Panel({ children, className, title, action, padded = true, id }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode; padded?: boolean; id?: string }) {
  return (
    <section id={id} className={cn('rounded-lg border border-line bg-surface', className)}>
      {(title || action) && (
        <header className="flex min-h-11 items-center justify-between gap-3 border-b border-line px-4 py-2">
          <h2 className="text-[13px] font-semibold text-ink">{title}</h2>
          {action}
        </header>
      )}
      <div className={cn(padded && 'p-4')}>{children}</div>
    </section>
  );
}

export function PageHeader({ title, eyebrow, description, actions, className }: { title: ReactNode; eyebrow?: ReactNode; description?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn('mb-6 flex flex-wrap items-end justify-between gap-4', className)}>
      <div className="min-w-0">
        {eyebrow && <div className="mb-1.5 text-[12px] font-medium text-muted">{eyebrow}</div>}
        <h1 className="font-serif text-[34px] leading-[1.05] tracking-[-0.015em] text-ink">{title}</h1>
        {description && <p className="mt-2 max-w-[640px] text-[13.5px] text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Instrument-readout KPI: small label, big mono number, optional footnote. */
export function Readout({ label, value, unit, note, tone, className }: { label: ReactNode; value: number | string | null | undefined; unit?: string; note?: ReactNode; tone?: 'accent' | 'danger' | 'warn' | 'ok'; className?: string }) {
  return (
    <div className={cn('min-w-0 px-4 py-3.5', className)}>
      <div className="text-[12px] text-muted">{label}</div>
      <div className={cn('mt-1.5 flex items-baseline gap-1 font-mono text-[26px] leading-none tracking-tight text-ink', tone === 'accent' && 'text-accent', tone === 'danger' && 'text-danger', tone === 'warn' && 'text-warn', tone === 'ok' && 'text-ok')}>
        {typeof value === 'number' ? <CountUp value={value} /> : (value ?? '—')}
        {unit && <span className="font-sans text-[12px] text-muted">{unit}</span>}
      </div>
      {note && <div className="mt-1.5 truncate text-[12px] text-muted">{note}</div>}
    </div>
  );
}

const counted = new Set<string>();
/** Count up once per session per label so it doesn't replay on every visit. */
export function CountUp({ value, decimals = Number.isInteger(value) ? 0 : 1 }: { value: number; decimals?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const key = `${value}`;
  const [shown, setShown] = useState(() => (counted.has(key) ? value : 0));
  useEffect(() => {
    if (!inView || counted.has(key)) {
      setShown(value);
      return;
    }
    counted.add(key);
    const c = animate(0, value, { duration: 0.6, ease: [0.16, 1, 0.3, 1], onUpdate: (v) => setShown(v) });
    return () => c.stop();
  }, [inView, value, key]);
  return <span ref={ref}>{shown.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}</span>;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn('animate-pulse rounded-md bg-surface-2', className)} />;
}

export function SkeletonRows({ rows = 6 }: { rows?: number }) {
  return (
    <div className="divide-y divide-line">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-4 px-4 py-3">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-4 w-24" />
          <Skeleton className="ml-auto h-4 w-16" />
        </div>
      ))}
    </div>
  );
}

/** Empty states use small line drawings in the icon stroke style — never stock art. */
export function Empty({ title, children, action, art = 'flask', className }: { title: ReactNode; children?: ReactNode; action?: ReactNode; art?: 'flask' | 'box' | 'calendar' | 'search' | 'check'; className?: string }) {
  return (
    <div className={cn('graph-paper flex flex-col items-center justify-center rounded-lg px-6 py-12 text-center', className)}>
      <EmptyArt kind={art} />
      <h3 className="mt-4 text-[14px] font-semibold text-ink">{title}</h3>
      {children && <p className="mt-1 max-w-[340px] text-[13px] text-muted">{children}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

function EmptyArt({ kind }: { kind: string }) {
  const s = { fill: 'none', stroke: 'var(--muted)', strokeWidth: 1.5, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };
  return (
    <svg viewBox="0 0 64 64" className="size-14">
      {kind === 'flask' && (
        <>
          <path {...s} d="M24 10h16M27 10v16L14 50a3 3 0 0 0 2.6 4.5h30.8A3 3 0 0 0 50 50L37 26V10" />
          <path d="M19 41h26l4.4 9a3 3 0 0 1-2.6 4.5H17.2a3 3 0 0 1-2.6-4.5Z" fill="var(--accent)" opacity=".18" />
          <circle cx="30" cy="46" r="1.6" fill="var(--accent)" />
          <circle cx="36" cy="49" r="1" fill="var(--accent)" />
        </>
      )}
      {kind === 'box' && (
        <>
          <rect {...s} x="12" y="12" width="40" height="40" rx="3" />
          {[0, 1, 2, 3].map((r) => [0, 1, 2, 3].map((c) => <circle key={`${r}${c}`} cx={20 + c * 8} cy={20 + r * 8} r="2.6" {...s} strokeWidth={1.2} />))}
          <circle cx="36" cy="28" r="2.6" fill="var(--accent)" />
        </>
      )}
      {kind === 'calendar' && (
        <>
          <rect {...s} x="12" y="14" width="40" height="38" rx="3" />
          <path {...s} d="M12 24h40M22 10v8M42 10v8" />
          <rect x="30" y="32" width="12" height="8" rx="1.5" fill="var(--accent)" opacity=".25" />
        </>
      )}
      {kind === 'search' && (
        <>
          <circle {...s} cx="28" cy="28" r="13" />
          <path {...s} d="M38 38l12 12" />
        </>
      )}
      {kind === 'check' && (
        <>
          <circle {...s} cx="32" cy="32" r="20" />
          <path d="M23 32.5l6 6 12-13" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}

export function Avatar({ name, className, size = 28 }: { name: string; className?: string; size?: number }) {
  // Stable warm hue from the name — no random gradients.
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) % 360;
  const hue = [18, 32, 150, 200, 220, 260, 340][h % 7];
  return (
    <span
      className={cn('inline-grid shrink-0 place-items-center rounded-full font-medium text-ink', className)}
      style={{ width: size, height: size, fontSize: size * 0.38, background: `oklch(0.9 0.04 ${hue})`, color: `oklch(0.35 0.06 ${hue})` }}
      title={name}
    >
      {initials(name)}
    </span>
  );
}

export function TabsBar({ value, onValueChange, tabs, className }: { value: string; onValueChange: (v: string) => void; tabs: { value: string; label: ReactNode; count?: number }[]; className?: string }) {
  return (
    <Tabs.Root value={value} onValueChange={onValueChange}>
      <Tabs.List className={cn('relative flex gap-5 border-b border-line', className)}>
        {tabs.map((t) => (
          <Tabs.Trigger key={t.value} value={t.value} className="group relative -mb-px flex h-9 items-center gap-1.5 text-[13px] font-medium text-muted outline-none transition-colors hover:text-ink data-[state=active]:text-ink">
            {t.label}
            {t.count !== undefined && <span className="rounded bg-surface-2 px-1.5 font-mono text-[11px] text-muted">{t.count}</span>}
            {value === t.value && <motion.span layoutId="tab-underline" className="absolute inset-x-0 -bottom-px h-[2px] bg-ink" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
    </Tabs.Root>
  );
}

/** Thin progress meter (stock levels, utilization, reliability). */
export function Meter({ value, max = 100, tone = 'ink', className }: { value: number; max?: number; tone?: 'ink' | 'accent' | 'danger' | 'warn' | 'ok'; className?: string }) {
  const pct = Math.max(0, Math.min(100, (value / (max || 1)) * 100));
  const color = { ink: 'bg-ink', accent: 'bg-accent', danger: 'bg-danger', warn: 'bg-warn', ok: 'bg-ok' }[tone];
  return (
    <div className={cn('h-1 w-full overflow-hidden rounded-full bg-surface-2', className)}>
      <motion.div className={cn('h-full rounded-full', color)} initial={{ width: 0 }} animate={{ width: `${pct}%` }} transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }} />
    </div>
  );
}

export function KeyValue({ items, className }: { items: [ReactNode, ReactNode][]; className?: string }) {
  return (
    <dl className={cn('grid grid-cols-[minmax(110px,auto)_1fr] gap-x-4 gap-y-2.5 text-[13px]', className)}>
      {items.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt className="text-muted">{k}</dt>
          <dd className="min-w-0 text-ink">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
