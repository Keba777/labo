'use client';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { motion } from 'motion/react';
import { ArrowRight, CalendarPlus, Check, Flask, QrCode, Timer, Wrench, X, Certificate, ArrowUpRight } from '@phosphor-icons/react';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { Booking } from '@/lib/types';
import { ago, cn, daysUntil, duration, fmtWhen } from '@/lib/utils';
import { canCheckIn, useBookingAction } from '@/features/bookings';
import { PageHeader, Panel, Readout, Empty, Skeleton, Avatar } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { StatusBadge } from '@/components/ui/badge';
import { Tip } from '@/components/ui/overlay';

interface Dash {
  kpis: { instruments: number; available: number; inUse: number; maintenance: number; pendingApprovals: number | null; lowStock: number; expiringLots: number; samplesStored: number; openTickets: number };
  bookingsTrend: { day: string; n: number }[];
  myUpcoming: Booking[];
  pending: Booking[];
  alerts: {
    lowStock: { _id: string; name: string; quantity: number; unit: string; reorderLevel: number }[];
    expiringLots: { _id: string; lotNumber: string; expiresAt: string; quantity: number; item: { _id: string; name: string; unit: string } }[];
    calibrationDue: { _id: string; name: string; calibration: { nextDueAt: string } }[];
    certificationsExpiring: { _id: string; expiresAt: string; equipment: { _id: string; name: string } }[];
  };
  activity: { _id: string; actorName?: string; action: string; summary: string; createdAt: string }[];
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

export default function Dashboard() {
  const { me, lab, can } = useSession();
  const { data, isLoading } = useQuery({ queryKey: ['dashboard', lab?.id], queryFn: () => api<Dash>('/dashboard'), refetchInterval: 60_000 });
  const action = useBookingAction();
  const first = me?.user.name.split(' ')[0];
  const k = data?.kpis;

  return (
    <>
      <PageHeader
        eyebrow={`${format(new Date(), 'EEEE d MMMM')} · ${lab?.name}`}
        title={
          <>
            {greeting()}, <em className="text-ink-2">{first}.</em>
          </>
        }
        actions={
          <>
            <Link href="/scan">
              <Button>
                <QrCode className="size-4" /> Scan
              </Button>
            </Link>
            {can('booking:create') && (
              <Link href="/bookings?new=1">
                <Button variant="primary">
                  <CalendarPlus className="size-4" /> New booking
                </Button>
              </Link>
            )}
          </>
        }
      />

      {/* Instrument-panel readouts */}
      <section className="mb-6 grid grid-cols-2 overflow-hidden rounded-lg border border-line bg-surface sm:grid-cols-4 lg:grid-cols-7 [&>*]:border-line [&>*]:border-b sm:[&>*]:border-r lg:[&>*]:border-b-0">
        {isLoading || !k ? (
          Array.from({ length: 7 }).map((_, i) => (
            <div key={i} className="px-4 py-3.5">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="mt-3 h-6 w-12" />
            </div>
          ))
        ) : (
          <>
            <Readout label="Available now" value={k.available} note={`of ${k.instruments} instruments`} />
            <Readout label="In use" value={k.inUse} tone={k.inUse ? 'accent' : undefined} note="live sessions" />
            <Readout label="Down for service" value={k.maintenance} tone={k.maintenance ? 'warn' : undefined} note={`${k.openTickets} open tickets`} />
            {k.pendingApprovals !== null ? <Readout label="Awaiting approval" value={k.pendingApprovals} tone={k.pendingApprovals ? 'accent' : undefined} note="booking requests" /> : <Readout label="My reliability" value={me?.user.reliability ?? 100} unit="%" note="drops on no-shows" />}
            <Readout label="Low stock" value={k.lowStock} tone={k.lowStock ? 'danger' : undefined} note="below reorder level" />
            <Readout label="Expiring ≤ 30 d" value={k.expiringLots} tone={k.expiringLots ? 'warn' : undefined} note="reagent lots" />
            <Readout label="Samples stored" value={k.samplesStored} note="across all boxes" className="lg:border-r-0" />
          </>
        )}
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-6">
          <Panel
            title="Your next sessions"
            padded={false}
            action={
              <Link href="/bookings" className="flex items-center gap-1 text-[12.5px] text-muted hover:text-ink">
                All bookings <ArrowRight className="size-3" />
              </Link>
            }
          >
            {isLoading ? (
              <div className="space-y-3 p-4">
                <Skeleton className="h-12" />
                <Skeleton className="h-12" />
              </div>
            ) : !data?.myUpcoming.length ? (
              <Empty art="calendar" title="Nothing booked" className="m-3" action={can('booking:create') && <Link href="/bookings?new=1"><Button size="sm">Book an instrument</Button></Link>}>
                Reserve time on any instrument you're certified for.
              </Empty>
            ) : (
              <ul className="divide-y divide-line">
                {data.myUpcoming.map((b, i) => (
                  <motion.li key={b._id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }} className="flex items-center gap-4 px-4 py-3">
                    <TimeChip date={b.start} live={b.status === 'checked_in'} />
                    <div className="min-w-0 flex-1">
                      <Link href={`/equipment/${b.equipment._id}`} className="block truncate text-[13.5px] font-medium hover:underline">
                        {b.equipment.name}
                      </Link>
                      <div className="truncate text-[12.5px] text-muted">
                        {fmtWhen(b.start)} · {duration(b.start, b.end)}
                        {b.purpose && ` · ${b.purpose}`}
                      </div>
                    </div>
                    <StatusBadge status={b.status} />
                    {canCheckIn(b) && (
                      <Button size="sm" variant="accent" loading={action.isPending && action.variables?.id === b._id} onClick={() => action.mutate({ id: b._id, action: 'checkin' })}>
                        Check in
                      </Button>
                    )}
                    {b.status === 'checked_in' && (
                      <Button size="sm" variant="primary" loading={action.isPending && action.variables?.id === b._id} onClick={() => action.mutate({ id: b._id, action: 'checkout' })}>
                        Check out
                      </Button>
                    )}
                  </motion.li>
                ))}
              </ul>
            )}
          </Panel>

          {can('booking:approve') && (
            <Panel
              title={
                <span className="flex items-center gap-2">
                  Awaiting your approval {!!data?.pending.length && <span className="rounded bg-accent-soft px-1.5 font-mono text-[11px] text-accent">{data.kpis.pendingApprovals}</span>}
                </span>
              }
              padded={false}
              action={
                <Link href="/bookings?tab=approvals" className="flex items-center gap-1 text-[12.5px] text-muted hover:text-ink">
                  Review all <ArrowRight className="size-3" />
                </Link>
              }
            >
              {!data?.pending.length ? (
                <div className="flex items-center gap-2 px-4 py-5 text-[13px] text-muted">
                  <Check className="size-4 text-ok" /> No requests waiting.
                </div>
              ) : (
                <ul className="divide-y divide-line">
                  {data.pending.map((b) => (
                    <li key={b._id} className="flex items-center gap-3 px-4 py-3">
                      <Avatar name={b.user.name} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[13.5px]">
                          <span className="font-medium">{b.user.name}</span> <span className="text-muted">·</span> {b.equipment.name}
                        </div>
                        <div className="truncate text-[12.5px] text-muted">
                          {fmtWhen(b.start)} · {duration(b.start, b.end)}
                          {b.user.reliability !== undefined && b.user.reliability < 90 && <span className="text-warn"> · reliability {b.user.reliability}%</span>}
                        </div>
                      </div>
                      <Tip content="Decline">
                        <Button size="icon" variant="ghost" onClick={() => action.mutate({ id: b._id, action: 'reject' })} aria-label="Decline">
                          <X className="size-4" />
                        </Button>
                      </Tip>
                      <Button size="sm" variant="primary" onClick={() => action.mutate({ id: b._id, action: 'approve' })}>
                        Approve
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}

          <Panel title="Instrument bookings · last 14 days">
            <TrendBars data={data?.bookingsTrend ?? []} />
          </Panel>
        </div>

        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-6">
          <Panel title="Needs attention" padded={false}>
            <Alerts data={data} />
          </Panel>
          <Panel
            title="Lab activity"
            padded={false}
            action={
              can('audit:read') && (
                <Link href="/audit" className="flex items-center gap-1 text-[12.5px] text-muted hover:text-ink">
                  Audit trail <ArrowUpRight className="size-3" />
                </Link>
              )
            }
          >
            <ol className="relative px-4 py-3">
              <span className="absolute bottom-4 left-[21px] top-4 w-px bg-line" />
              {data?.activity.map((a) => (
                <li key={a._id} className="relative flex gap-3 py-1.5">
                  <span className={cn('relative mt-[7px] size-[7px] shrink-0 rounded-full ring-4 ring-surface', a.action.includes('no_show') || a.action.includes('maintenance') ? 'bg-warn' : a.action.startsWith('booking') ? 'bg-info' : 'bg-line-2')} />
                  <div className="min-w-0 text-[12.5px] leading-snug">
                    <span className="font-medium text-ink">{a.actorName ?? 'System'}</span> <span className="text-ink-2">{a.summary}</span>
                    <div className="text-[11.5px] text-faint">{ago(a.createdAt)}</div>
                  </div>
                </li>
              ))}
              {!data?.activity.length && <li className="py-4 text-[13px] text-muted">No activity yet.</li>}
            </ol>
          </Panel>
        </div>
      </div>
    </>
  );
}

function TimeChip({ date, live }: { date: string; live?: boolean }) {
  const d = new Date(date);
  return (
    <div className={cn('grid w-12 shrink-0 place-items-center rounded-md border py-1 text-center', live ? 'border-accent/40 bg-accent-soft' : 'border-line bg-paper')}>
      <span className={cn('text-[10.5px] font-medium uppercase tracking-wider', live ? 'text-accent' : 'text-muted')}>{live ? 'Now' : format(d, 'EEE')}</span>
      <span className="font-mono text-[13px] leading-tight text-ink">{format(d, 'HH:mm')}</span>
    </div>
  );
}

function TrendBars({ data }: { data: { day: string; n: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.n));
  return (
    <div>
      <div className="flex h-28 items-end gap-1.5">
        {data.map((d, i) => {
          const weekend = [0, 6].includes(new Date(d.day).getDay());
          const today = i === data.length - 1;
          return (
            <Tip key={d.day} content={`${format(new Date(d.day), 'EEE d MMM')} · ${d.n} bookings`}>
              <div className="flex h-full flex-1 items-end">
                <motion.div
                  className={cn('w-full rounded-[2px]', today ? 'bg-accent' : weekend ? 'bg-line-2' : 'bg-ink/80')}
                  initial={{ height: 0 }}
                  animate={{ height: `${Math.max(3, (d.n / max) * 100)}%` }}
                  transition={{ duration: 0.5, delay: i * 0.02, ease: [0.16, 1, 0.3, 1] }}
                />
              </div>
            </Tip>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between font-mono text-[11px] text-faint">
        <span>{data[0] && format(new Date(data[0].day), 'd MMM')}</span>
        <span>today</span>
      </div>
    </div>
  );
}

function Alerts({ data }: { data?: Dash }) {
  if (!data) return <div className="space-y-2 p-4"><Skeleton className="h-10" /><Skeleton className="h-10" /></div>;
  const rows: { key: string; icon: React.ReactNode; title: React.ReactNode; meta: React.ReactNode; href: string; tone: string }[] = [];
  for (const l of data.alerts.expiringLots) {
    const days = daysUntil(l.expiresAt)!;
    rows.push({ key: 'e' + l._id, icon: <Timer className="size-4" />, title: l.item.name, meta: days < 0 ? `Lot ${l.lotNumber} expired ${-days} d ago` : `Lot ${l.lotNumber} expires in ${days} d`, href: `/inventory/${l.item._id}`, tone: days < 0 ? 'text-danger' : 'text-warn' });
  }
  for (const i of data.alerts.lowStock) rows.push({ key: 'l' + i._id, icon: <Flask className="size-4" />, title: i.name, meta: `${i.quantity} ${i.unit} left · reorder at ${i.reorderLevel}`, href: `/inventory/${i._id}`, tone: 'text-danger' });
  for (const e of data.alerts.calibrationDue) {
    const days = daysUntil(e.calibration.nextDueAt)!;
    rows.push({ key: 'c' + e._id, icon: <Wrench className="size-4" />, title: e.name, meta: days < 0 ? `Calibration overdue by ${-days} d — booking blocked` : `Calibration due in ${days} d`, href: `/equipment/${e._id}`, tone: days < 0 ? 'text-danger' : 'text-warn' });
  }
  for (const c of data.alerts.certificationsExpiring) rows.push({ key: 'x' + c._id, icon: <Certificate className="size-4" />, title: `Your ${c.equipment.name} certificate`, meta: `Expires in ${daysUntil(c.expiresAt)} d`, href: '/training', tone: 'text-warn' });

  if (!rows.length) return <Empty art="check" title="All clear" className="m-3">No expiring reagents, low stock or overdue calibrations.</Empty>;
  return (
    <ul className="divide-y divide-line">
      {rows.slice(0, 9).map((r) => (
        <li key={r.key}>
          <Link href={r.href} className="flex items-start gap-3 px-4 py-2.5 hover:bg-surface-2">
            <span className={cn('mt-0.5', r.tone)}>{r.icon}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium">{r.title}</span>
              <span className="block text-[12px] text-muted">{r.meta}</span>
            </span>
          </Link>
        </li>
      ))}
      {rows.length > 9 && <li className="px-4 py-2 text-[12px] text-muted">+{rows.length - 9} more</li>}
    </ul>
  );
}
