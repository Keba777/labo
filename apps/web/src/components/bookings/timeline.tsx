'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { motion } from 'motion/react';
import { format, isSameDay } from 'date-fns';
import { LockSimple, Wrench } from '@phosphor-icons/react';
import type { Booking, Equipment } from '@/lib/types';
import { cn, duration } from '@/lib/utils';
import { Dot } from '@/components/ui/badge';
import { Tip } from '@/components/ui/overlay';
import { STATUS_TONE } from '@/lib/utils';

const START_H = 7;
const END_H = 20;
const SPAN = (END_H - START_H) * 60; // minutes
const SNAP = 15;
const ROW_H = 52;

const minutesOf = (d: Date, day: Date) => (d.getTime() - new Date(day.getFullYear(), day.getMonth(), day.getDate(), START_H).getTime()) / 60000;

/**
 * Resource timeline: instruments as rows, the working day as columns.
 * Drag across empty space to draft a booking (snaps to 15 min).
 */
export function Timeline({
  day,
  equipment,
  bookings,
  meId,
  isManager,
  onDraft,
  onOpen,
}: {
  day: Date;
  equipment: Equipment[];
  bookings: Booking[];
  meId?: string;
  isManager: boolean;
  onDraft: (equipmentId: string, start: Date, end: Date) => void;
  onOpen: (b: Booking) => void;
}) {
  const [drag, setDrag] = useState<{ eq: string; a: number; b: number } | null>(null);
  const [now, setNow] = useState(() => new Date());
  const trackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  const byEq = useMemo(() => {
    const m = new Map<string, Booking[]>();
    for (const b of bookings) {
      if (['cancelled', 'rejected'].includes(b.status)) continue;
      const k = b.equipment._id;
      m.set(k, [...(m.get(k) ?? []), b]);
    }
    return m;
  }, [bookings]);

  const pxToMin = (clientX: number) => {
    const r = trackRef.current!.getBoundingClientRect();
    const raw = ((clientX - r.left) / r.width) * SPAN;
    return Math.max(0, Math.min(SPAN, Math.round(raw / SNAP) * SNAP));
  };
  const toDate = (m: number) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), START_H, m);

  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => setDrag((d) => (d ? { ...d, b: pxToMin(e.clientX) } : d));
    const up = () => {
      setDrag((d) => {
        if (d) {
          let a = Math.min(d.a, d.b);
          let b = Math.max(d.a, d.b);
          if (b - a < SNAP) b = Math.min(SPAN, a + 60); // a click = one-hour draft
          if (b - a < SNAP) a = b - 60;
          onDraft(d.eq, toDate(a), toDate(b));
        }
        return null;
      });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up, { once: true });
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag !== null]);

  const showNow = isSameDay(now, day) && minutesOf(now, day) >= 0 && minutesOf(now, day) <= SPAN;
  const hours = Array.from({ length: END_H - START_H + 1 }, (_, i) => START_H + i);

  return (
    <div className="overflow-hidden rounded-lg border border-line bg-surface">
      <div className="scrollbar-thin overflow-x-auto">
        <div className="min-w-[980px]">
          {/* hour ruler */}
          <div className="sticky top-0 z-10 grid grid-cols-[248px_1fr] border-b border-line bg-surface">
            <div className="border-r border-line px-4 py-2 text-[11.5px] font-medium uppercase tracking-[0.08em] text-faint">Instrument</div>
            <div className="relative h-8">
              {hours.map((h, i) => (
                <span key={h} className="absolute top-2 -translate-x-1/2 font-mono text-[11px] text-faint" style={{ left: `${(i / (hours.length - 1)) * 100}%`, transform: i === 0 ? 'translateX(4px)' : i === hours.length - 1 ? 'translateX(calc(-100% - 4px))' : undefined }}>
                  {String(h).padStart(2, '0')}
                </span>
              ))}
            </div>
          </div>

          {equipment.map((e, rowIdx) => {
            const down = ['maintenance', 'out_of_service'].includes(e.status);
            const locked = e.bookingRules.requiresCertification && !e.myCertificationExpiresAt && !isManager;
            const rowBookings = byEq.get(e._id) ?? [];
            return (
              <div key={e._id} className="grid grid-cols-[248px_1fr] border-b border-line last:border-b-0" style={{ height: ROW_H }}>
                <Link href={`/equipment/${e._id}`} className="group flex min-w-0 items-center gap-2.5 border-r border-line px-4 hover:bg-surface-2">
                  <Dot tone={STATUS_TONE[e.status]} pulse={e.status === 'in_use'} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium group-hover:underline">{e.name}</span>
                    <span className="block truncate font-mono text-[11px] text-faint">{e.assetTag}</span>
                  </span>
                  {locked && (
                    <Tip content="You need training on this instrument before booking">
                      <LockSimple className="size-3.5 shrink-0 text-faint" />
                    </Tip>
                  )}
                  {down && (
                    <Tip content="Out for maintenance">
                      <Wrench className="size-3.5 shrink-0 text-warn" />
                    </Tip>
                  )}
                </Link>

                <div
                  ref={rowIdx === 0 ? trackRef : undefined}
                  className={cn('relative select-none', down ? 'cursor-not-allowed bg-[repeating-linear-gradient(135deg,transparent_0_6px,var(--grid)_6px_12px)]' : locked ? 'cursor-not-allowed' : 'cursor-crosshair')}
                  onPointerDown={(ev) => {
                    if (down || locked || ev.button !== 0) return;
                    if ((ev.target as HTMLElement).closest('[data-block]')) return;
                    if (!trackRef.current) return;
                    const m = pxToMin(ev.clientX);
                    setDrag({ eq: e._id, a: m, b: m });
                  }}
                >
                  {/* hour grid */}
                  {hours.slice(1, -1).map((h, i) => (
                    <span key={h} className="pointer-events-none absolute inset-y-0 w-px bg-line/70" style={{ left: `${((i + 1) / (hours.length - 1)) * 100}%` }} />
                  ))}

                  {rowBookings.map((b) => {
                    const s = new Date(b.start);
                    const en = new Date(b.end);
                    const a = Math.max(0, minutesOf(s, day));
                    const z = Math.min(SPAN, minutesOf(en, day));
                    if (z <= 0 || a >= SPAN) return null;
                    const mine = b.user._id === meId;
                    const styles: Record<string, string> = {
                      approved: mine ? 'bg-ink text-paper border-ink' : 'bg-surface-2 text-ink border-line-2',
                      pending: 'bg-warn-soft text-warn border-warn/40 border-dashed',
                      checked_in: 'bg-accent text-white border-accent',
                      completed: 'bg-paper text-muted border-line',
                      no_show: 'bg-danger-soft text-danger border-danger/30 line-through',
                    };
                    return (
                      <Tip
                        key={b._id}
                        content={
                          <span>
                            <b>{b.user.name}</b> · {format(s, 'HH:mm')}–{format(en, 'HH:mm')} ({duration(s, en)})
                            {b.purpose && <span className="block opacity-80">{b.purpose}</span>}
                          </span>
                        }
                      >
                        <motion.button
                          data-block
                          layout
                          initial={{ opacity: 0, scale: 0.96 }}
                          animate={{ opacity: 1, scale: 1 }}
                          onClick={() => onOpen(b)}
                          className={cn('absolute inset-y-1.5 overflow-hidden rounded-[5px] border px-2 text-left transition-[filter] hover:brightness-95', styles[b.status] ?? styles.approved)}
                          style={{ left: `calc(${(a / SPAN) * 100}% + 1px)`, width: `calc(${((z - a) / SPAN) * 100}% - 2px)` }}
                        >
                          <span className="block truncate text-[12px] font-medium leading-[18px]">{b.user.name.split(' ')[0]}</span>
                          <span className="block truncate font-mono text-[10.5px] leading-[14px] opacity-75">
                            {format(s, 'HH:mm')}
                            {b.status === 'checked_in' ? ' · live' : b.status === 'pending' ? ' · pending' : ''}
                          </span>
                        </motion.button>
                      </Tip>
                    );
                  })}

                  {drag?.eq === e._id && (
                    <div
                      className="pointer-events-none absolute inset-y-1.5 rounded-[5px] border-2 border-accent bg-accent/10"
                      style={{ left: `${(Math.min(drag.a, drag.b) / SPAN) * 100}%`, width: `${(Math.abs(drag.b - drag.a) / SPAN) * 100}%` }}
                    >
                      <span className="absolute -top-0.5 left-1.5 font-mono text-[10.5px] text-accent">
                        {format(toDate(Math.min(drag.a, drag.b)), 'HH:mm')}–{format(toDate(Math.max(drag.a, drag.b)), 'HH:mm')}
                      </span>
                    </div>
                  )}

                  {showNow && (
                    <span className="pointer-events-none absolute inset-y-0 z-[1] w-[2px] bg-accent" style={{ left: `${(minutesOf(now, day) / SPAN) * 100}%` }}>
                      {rowIdx === 0 && <span className="absolute -left-[3px] -top-[3px] size-2 rounded-full bg-accent" />}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function TimelineLegend() {
  const items = [
    ['bg-ink', 'Yours'],
    ['bg-surface-2 border border-line-2', 'Booked'],
    ['bg-warn-soft border border-dashed border-warn/50', 'Pending'],
    ['bg-accent', 'In progress'],
    ['bg-paper border border-line', 'Completed'],
  ];
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-muted">
      {items.map(([c, l]) => (
        <span key={l} className="flex items-center gap-1.5">
          <span className={cn('inline-block h-3 w-4 rounded-[3px]', c)} />
          {l}
        </span>
      ))}
      <span className="flex items-center gap-1.5">
        <span className="inline-block h-3 w-[2px] bg-accent" /> Now
      </span>
      <span className="text-faint">· Drag on a row to book</span>
    </div>
  );
}
