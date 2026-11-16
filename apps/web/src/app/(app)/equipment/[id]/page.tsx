'use client';
import { use, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bar, BarChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { ArrowLeft, CalendarPlus, Certificate, LockSimple, PencilSimple, QrCode, ShieldCheck, Warning, Wrench } from '@phosphor-icons/react';
import { api, post } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { Booking, Equipment, Ticket } from '@/lib/types';
import { cn, daysUntil, duration, fmtDate, fmtMins, fmtWhen, num } from '@/lib/utils';
import { Avatar, Empty, KeyValue, Panel, Readout, Skeleton } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { Badge, Specimen, StatusBadge } from '@/components/ui/badge';
import { EquipmentForm } from '@/components/equipment/equipment-form';
import { ReportFault } from '@/components/equipment/report-fault';
import { QrLabel } from '@/components/equipment/qr-label';

type Detail = Equipment & {
  upcoming: Booking[];
  recent: Booking[];
  certified: { _id: string; expiresAt: string; user: { _id: string; name: string; title: string } }[];
  tickets: Ticket[];
  usage30: { day: string; hours: number }[];
  stats: { hours30: number; utilization30: number; openTickets: number };
};

export default function EquipmentDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can, lab } = useSession();
  const qc = useQueryClient();
  const { data: e, isLoading, error } = useQuery({ queryKey: ['equipment-detail', id], queryFn: () => api<Detail>(`/equipment/${id}`) });
  const [edit, setEdit] = useState(false);
  const [fault, setFault] = useState(false);
  const [qr, setQr] = useState(false);
  const calibrate = useMutation({
    mutationFn: () => post(`/equipment/${id}/calibrate`, {}),
    onSuccess: () => {
      toast.success('Calibration recorded');
      qc.invalidateQueries({ queryKey: ['equipment-detail', id] });
    },
  });

  if (error) return <Empty art="search" title="Instrument not found" action={<Link href="/equipment"><Button>Back to instruments</Button></Link>} />;
  if (isLoading || !e)
    return (
      <div className="grid gap-4">
        <Skeleton className="h-10 w-80" />
        <Skeleton className="h-24" />
        <Skeleton className="h-64" />
      </div>
    );

  const manager = can('booking:bypass-rules');
  const gated = e.bookingRules.requiresCertification;
  const certified = !!e.myCertificationExpiresAt;
  const calDays = e.calibration?.intervalDays ? daysUntil(e.calibration.nextDueAt) : null;
  const down = ['maintenance', 'out_of_service'].includes(e.status);

  return (
    <>
      <Link href="/equipment" className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-ink">
        <ArrowLeft className="size-3.5" /> Instruments
      </Link>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Specimen>{e.assetTag}</Specimen>
            <StatusBadge status={e.status} />
            <Badge>{e.category}</Badge>
          </div>
          <h1 className="font-serif text-[38px] leading-[1.05] tracking-[-0.015em]">{e.name}</h1>
          <p className="mt-1.5 text-[13.5px] text-muted">
            {e.manufacturer} · {e.model} · {e.location?.path ?? 'No room assigned'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setQr(true)}>
            <QrCode className="size-4" /> QR label
          </Button>
          <Button onClick={() => setFault(true)}>
            <Warning className="size-4" /> Report fault
          </Button>
          {can('equipment:write') && (
            <Button onClick={() => setEdit(true)}>
              <PencilSimple className="size-4" /> Edit
            </Button>
          )}
          {can('booking:create') && (
            <Link href={down || (gated && !certified && !manager) ? '#' : `/bookings?new=1&equipment=${e._id}`} aria-disabled={down || (gated && !certified && !manager)}>
              <Button variant="primary" disabled={down || (gated && !certified && !manager)}>
                <CalendarPlus className="size-4" /> Book
              </Button>
            </Link>
          )}
        </div>
      </div>

      {down && (
        <div className="mb-6 flex items-center gap-3 rounded-lg border border-warn/30 bg-warn-soft px-4 py-3 text-[13px] text-warn">
          <Wrench className="size-4 shrink-0" />
          <span>
            Out of service for maintenance. Bookings are closed until the open ticket is resolved.
            {e.tickets.find((t) => t.status !== 'resolved') && <b className="ml-1 font-medium">{e.tickets.find((t) => t.status !== 'resolved')!.code}: {e.tickets.find((t) => t.status !== 'resolved')!.title}</b>}
          </span>
        </div>
      )}

      <section className="mb-6 grid grid-cols-2 overflow-hidden rounded-lg border border-line bg-surface md:grid-cols-4 [&>*]:border-line max-md:[&>*:nth-child(-n+2)]:border-b md:[&>*:not(:last-child)]:border-r">
        <Readout label="Used, last 30 days" value={e.stats.hours30} unit="h" />
        <Readout label="Utilisation" value={e.stats.utilization30} unit="%" note="of a 10-hour working day" />
        <Readout label="Lifetime logged use" value={Math.round(e.usageMinutes / 60)} unit="h" />
        <Readout label="Open tickets" value={e.stats.openTickets} tone={e.stats.openTickets ? 'warn' : undefined} />
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-6">
          <Panel title="Daily use · last 30 days">
            {e.usage30.length ? (
              <div className="h-44">
                <ResponsiveContainer>
                  <BarChart data={e.usage30} margin={{ top: 4, right: 0, left: -28, bottom: 0 }}>
                    <XAxis dataKey="day" tickFormatter={(v) => format(new Date(v), 'd MMM')} tick={{ fontSize: 11, fill: 'var(--faint)' }} axisLine={false} tickLine={false} minTickGap={24} />
                    <YAxis tick={{ fontSize: 11, fill: 'var(--faint)' }} axisLine={false} tickLine={false} allowDecimals={false} />
                    <RTooltip cursor={{ fill: 'var(--surface-2)' }} contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 6, fontSize: 12 }} labelFormatter={(v) => format(new Date(v), 'EEE d MMM')} formatter={(v) => [`${v} h`, 'Used']} />
                    <Bar dataKey="hours" fill="var(--ink)" radius={[2, 2, 0, 0]} maxBarSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="py-6 text-center text-[13px] text-muted">No logged sessions in the last 30 days.</p>
            )}
          </Panel>

          <Panel title="Coming up" padded={false}>
            {!e.upcoming.length ? (
              <p className="px-4 py-6 text-[13px] text-muted">Free — no upcoming bookings.</p>
            ) : (
              <ul className="divide-y divide-line">
                {e.upcoming.map((b) => (
                  <li key={b._id} className="flex items-center gap-3 px-4 py-2.5">
                    <Avatar name={b.user.name} size={26} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px]">
                        <span className="font-medium">{b.user.name}</span> <span className="text-muted">· {b.purpose || 'No purpose given'}</span>
                      </div>
                      <div className="text-[12px] text-muted">
                        {fmtWhen(b.start)} · {duration(b.start, b.end)}
                      </div>
                    </div>
                    <StatusBadge status={b.status} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Maintenance history" padded={false} action={<Link href="/maintenance" className="text-[12.5px] text-muted hover:text-ink">All tickets</Link>}>
            {!e.tickets.length ? (
              <p className="px-4 py-6 text-[13px] text-muted">No tickets on record.</p>
            ) : (
              <ul className="divide-y divide-line">
                {e.tickets.map((t) => (
                  <li key={t._id} className="flex items-start gap-3 px-4 py-3">
                    <span className="mt-0.5 font-mono text-[12px] text-muted">{t.code}</span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-medium">{t.title}</div>
                      <div className="text-[12px] text-muted">
                        {t.type} · opened {fmtDate(t.createdAt)}
                        {t.assignedTo && ` · ${t.assignedTo.name}`}
                      </div>
                      {t.resolution && <div className="mt-1 text-[12.5px] text-ink-2">{t.resolution}</div>}
                    </div>
                    <StatusBadge status={t.status} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-6">
          <Panel title="Booking rules">
            <KeyValue
              items={[
                ['Session length', `${fmtMins(e.bookingRules.minMinutes)} – ${fmtMins(e.bookingRules.maxMinutes)}`],
                ['Book ahead', `up to ${e.bookingRules.maxDaysAhead} days`],
                ['Buffer', `${e.bookingRules.bufferMinutes} min between sessions`],
                ['Approval', e.bookingRules.requiresApproval ? <span className="inline-flex items-center gap-1"><ShieldCheck className="size-3.5" /> Manager approves</span> : 'Instant'],
                ['Internal rate', e.bookingRules.costPerHour ? `${num(e.bookingRules.costPerHour)} ETB / h` : 'Free'],
              ]}
            />
          </Panel>

          <Panel title="Training">
            {!gated ? (
              <p className="text-[13px] text-muted">No certification needed. Anyone in the lab can book it.</p>
            ) : (
              <>
                <div className={cn('flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-[13px]', certified ? 'border-ok/25 bg-ok-soft text-ok' : 'border-danger/20 bg-danger-soft text-danger')}>
                  {certified ? <Certificate className="mt-0.5 size-4 shrink-0" /> : <LockSimple className="mt-0.5 size-4 shrink-0" />}
                  <span>{certified ? `You're certified until ${fmtDate(e.myCertificationExpiresAt)}` : 'You are not certified on this instrument yet.'}</span>
                </div>
                <p className="mt-3 text-[12.5px] text-muted">
                  Module: <span className="text-ink">{e.training.sopTitle || '—'}</span> · valid {e.training.validityDays} days
                </p>
                <h4 className="mb-2 mt-4 text-[11.5px] font-medium uppercase tracking-[0.08em] text-faint">Certified ({e.certified.length})</h4>
                <ul className="grid gap-2">
                  {e.certified.map((c) => {
                    const days = daysUntil(c.expiresAt)!;
                    return (
                      <li key={c._id} className="flex items-center gap-2.5 text-[13px]">
                        <Avatar name={c.user.name} size={24} />
                        <span className="min-w-0 flex-1 truncate">{c.user.name}</span>
                        <span className={cn('font-mono text-[11.5px]', days < 30 ? 'text-warn' : 'text-faint')}>{days < 30 ? `${days} d left` : fmtDate(c.expiresAt, 'MMM yyyy')}</span>
                      </li>
                    );
                  })}
                </ul>
                {can('training:certify') && (
                  <Link href="/training" className="mt-4 inline-block text-[12.5px] text-muted underline decoration-line-2 underline-offset-4 hover:text-ink">
                    Manage certifications →
                  </Link>
                )}
              </>
            )}
          </Panel>

          <Panel title="Calibration">
            {!e.calibration?.intervalDays ? (
              <p className="text-[13px] text-muted">This instrument has no calibration schedule.</p>
            ) : (
              <>
                <KeyValue
                  items={[
                    ['Interval', `every ${e.calibration.intervalDays} days`],
                    ['Last done', fmtDate(e.calibration.lastAt)],
                    ['Next due', <span key="d" className={cn(calDays! < 0 ? 'font-medium text-danger' : calDays! < 15 ? 'text-warn' : '')}>{fmtDate(e.calibration.nextDueAt)} {calDays! < 0 ? `(overdue ${-calDays!} d)` : `(${calDays} d)`}</span>],
                  ]}
                />
                {calDays! < 0 && <p className="mt-3 text-[12.5px] text-danger">Bookings are blocked until it's calibrated.</p>}
                {can('equipment:write') && (
                  <Button size="sm" className="mt-4" loading={calibrate.isPending} onClick={() => calibrate.mutate()}>
                    Record calibration today
                  </Button>
                )}
              </>
            )}
          </Panel>

          <Panel title="Details">
            <KeyValue
              items={[
                ['Serial', <span key="s" className="font-mono text-[12.5px]">{e.serialNo || '—'}</span>],
                ['Room', e.location?.name ?? '—'],
                ['Biosafety', e.location?.safetyLevel || '—'],
                ['PPE', e.location?.ppe?.length ? e.location.ppe.join(', ') : '—'],
              ]}
            />
            {e.description && <p className="mt-4 border-t border-line pt-3 text-[13px] leading-relaxed text-ink-2">{e.description}</p>}
          </Panel>
        </div>
      </div>

      <EquipmentForm open={edit} onOpenChange={setEdit} equipment={e} />
      <ReportFault open={fault} onOpenChange={setFault} equipmentId={e._id} />
      <QrLabel open={qr} onOpenChange={setQr} code={e.assetTag} title={e.name} subtitle={`${lab?.code} · ${e.location?.name ?? ''}`} />
    </>
  );
}
