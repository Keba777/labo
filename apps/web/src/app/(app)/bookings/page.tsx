'use client';
import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { addDays, endOfDay, format, isToday, startOfDay, subDays } from 'date-fns';
import { CalendarPlus, CaretLeft, CaretRight, Check, X } from '@phosphor-icons/react';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { Booking, Equipment } from '@/lib/types';
import { cn, duration, fmtDate, fmtTime, fmtWhen } from '@/lib/utils';
import { canCheckIn, useBookingAction } from '@/features/bookings';
import { BookingDialog, type BookingDraft } from '@/components/bookings/booking-dialog';
import { Timeline, TimelineLegend } from '@/components/bookings/timeline';
import { Avatar, Empty, KeyValue, PageHeader, Panel, SkeletonRows, TabsBar } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { Input, Segmented, Textarea } from '@/components/ui/form';
import { Specimen, StatusBadge } from '@/components/ui/badge';
import { Drawer } from '@/components/ui/overlay';

function BookingsPage() {
  const params = useSearchParams();
  const router = useRouter();
  const { can, lab, me } = useSession();
  const [tab, setTab] = useState(params.get('tab') ?? 'timeline');
  const [day, setDay] = useState(() => startOfDay(new Date()));
  const [category, setCategory] = useState('all');
  const [draft, setDraft] = useState<BookingDraft>({});
  const [dialog, setDialog] = useState(false);
  const [open, setOpen] = useState<Booking | null>(null);

  useEffect(() => {
    if (params.get('new') === '1') {
      setDraft({ equipment: params.get('equipment') ?? undefined });
      setDialog(true);
      router.replace('/bookings');
    }
  }, [params, router]);

  const { data: eq } = useQuery({ queryKey: ['equipment', lab?.id, 'all'], queryFn: () => api<{ items: Equipment[]; categories: string[] }>('/equipment') });
  const { data: dayBookings, isLoading } = useQuery({
    queryKey: ['bookings', lab?.id, 'day', day.toISOString()],
    queryFn: () => api<{ items: Booking[] }>(`/bookings?from=${startOfDay(day).toISOString()}&to=${endOfDay(day).toISOString()}`),
    enabled: tab === 'timeline',
  });

  const rows = useMemo(() => (eq?.items ?? []).filter((e) => e.status !== 'retired' && (category === 'all' || e.category === category)), [eq, category]);
  const isManager = can('booking:approve');

  return (
    <>
      <PageHeader
        title="Bookings"
        description="Instrument time across the lab. Drag across a row to reserve a slot."
        actions={
          can('booking:create') && (
            <Button
              variant="primary"
              onClick={() => {
                setDraft({});
                setDialog(true);
              }}
            >
              <CalendarPlus className="size-4" /> New booking
            </Button>
          )
        }
      />
      <TabsBar
        value={tab}
        onValueChange={setTab}
        className="mb-5"
        tabs={[
          { value: 'timeline', label: 'Timeline' },
          { value: 'mine', label: 'My bookings' },
          ...(isManager ? [{ value: 'approvals', label: 'Approvals' }] : []),
          { value: 'history', label: 'History' },
        ]}
      />

      {tab === 'timeline' && (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div className="flex items-center rounded-md border border-line-2 bg-surface">
                <button className="grid size-8 place-items-center text-muted hover:text-ink" onClick={() => setDay((d) => subDays(d, 1))} aria-label="Previous day">
                  <CaretLeft className="size-4" />
                </button>
                <button className="h-8 border-x border-line px-3 text-[13px] font-medium hover:bg-surface-2" onClick={() => setDay(startOfDay(new Date()))}>
                  Today
                </button>
                <button className="grid size-8 place-items-center text-muted hover:text-ink" onClick={() => setDay((d) => addDays(d, 1))} aria-label="Next day">
                  <CaretRight className="size-4" />
                </button>
              </div>
              <h2 className="ml-1 font-serif text-[22px] leading-none">
                {isToday(day) ? 'Today' : format(day, 'EEEE')}
                <span className="ml-2 text-muted">{format(day, 'd MMMM')}</span>
              </h2>
              <Input type="date" value={format(day, 'yyyy-MM-dd')} onChange={(e) => e.target.value && setDay(startOfDay(new Date(e.target.value)))} className="ml-1 hidden w-[150px] md:block" />
            </div>
            <Segmented
              value={category}
              onChange={setCategory}
              options={[{ value: 'all', label: 'All' }, ...(eq?.categories ?? []).slice(0, 6).map((c) => ({ value: c, label: c }))]}
              className="max-w-full overflow-x-auto"
            />
          </div>
          {isLoading && !dayBookings ? (
            <Panel padded={false}>
              <SkeletonRows rows={8} />
            </Panel>
          ) : (
            <Timeline
              day={day}
              equipment={rows}
              bookings={dayBookings?.items ?? []}
              meId={me?.user.id}
              isManager={can('booking:bypass-rules')}
              onOpen={setOpen}
              onDraft={(equipment, start, end) => {
                if (!can('booking:create')) return;
                setDraft({ equipment, start, end });
                setDialog(true);
              }}
            />
          )}
          <div className="mt-3">
            <TimelineLegend />
          </div>
        </>
      )}

      {tab === 'mine' && <BookingList query="mine=1&status=pending,approved,checked_in&from=now" onOpen={setOpen} emptyText="You have no upcoming bookings." />}
      {tab === 'approvals' && <Approvals onOpen={setOpen} />}
      {tab === 'history' && <BookingList query={`${isManager ? '' : 'mine=1&'}status=completed,no_show,cancelled,rejected&sort=desc&limit=100`} onOpen={setOpen} emptyText="No past bookings yet." showUser={isManager} />}

      <BookingDialog open={dialog} onOpenChange={setDialog} draft={draft} />
      <BookingDrawer booking={open} onClose={() => setOpen(null)} />
    </>
  );
}

function BookingList({ query, onOpen, emptyText, showUser }: { query: string; onOpen: (b: Booking) => void; emptyText: string; showUser?: boolean }) {
  const { lab } = useSession();
  const q = query.replace('from=now', `from=${new Date().toISOString()}`);
  const { data, isLoading } = useQuery({ queryKey: ['bookings', lab?.id, query], queryFn: () => api<{ items: Booking[] }>(`/bookings?${q}`) });
  const action = useBookingAction();
  if (isLoading)
    return (
      <Panel padded={false}>
        <SkeletonRows />
      </Panel>
    );
  if (!data?.items.length) return <Empty art="calendar" title={emptyText} />;

  // group by day
  const groups = new Map<string, Booking[]>();
  for (const b of data.items) {
    const k = fmtDate(b.start, 'EEEE d MMMM');
    groups.set(k, [...(groups.get(k) ?? []), b]);
  }
  return (
    <div className="grid gap-5">
      {[...groups.entries()].map(([dayLabel, items]) => (
        <section key={dayLabel}>
          <h3 className="mb-2 text-[12px] font-medium uppercase tracking-[0.08em] text-faint">{dayLabel}</h3>
          <div className="overflow-hidden rounded-lg border border-line bg-surface">
            {items.map((b) => (
              <div key={b._id} className="flex items-center gap-4 border-b border-line px-4 py-3 last:border-0">
                <span className="w-[92px] shrink-0 font-mono text-[12.5px] text-ink-2">
                  {fmtTime(b.start)}–{fmtTime(b.end)}
                </span>
                <button onClick={() => onOpen(b)} className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-[13.5px] font-medium hover:underline">{b.equipment.name}</span>
                  <span className="block truncate text-[12.5px] text-muted">
                    {showUser && `${b.user.name} · `}
                    {b.project ? `${b.project.code} · ` : ''}
                    {b.purpose || 'No purpose given'}
                  </span>
                </button>
                <StatusBadge status={b.status} />
                {canCheckIn(b) && (
                  <Button size="sm" variant="accent" onClick={() => action.mutate({ id: b._id, action: 'checkin' })}>
                    Check in
                  </Button>
                )}
                {b.status === 'checked_in' && (
                  <Button size="sm" variant="primary" onClick={() => action.mutate({ id: b._id, action: 'checkout' })}>
                    Check out
                  </Button>
                )}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function Approvals({ onOpen }: { onOpen: (b: Booking) => void }) {
  const { lab } = useSession();
  const { data, isLoading } = useQuery({ queryKey: ['bookings', lab?.id, 'pending'], queryFn: () => api<{ items: Booking[] }>(`/bookings?status=pending&from=${new Date().toISOString()}`) });
  const action = useBookingAction();
  const [focus, setFocus] = useState(0);
  const items = data?.items ?? [];

  // Keyboard triage: J/K to move, A approve, R decline.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input,textarea,select,[role=dialog]')) return;
      const b = items[focus];
      if (e.key === 'j') setFocus((f) => Math.min(items.length - 1, f + 1));
      if (e.key === 'k') setFocus((f) => Math.max(0, f - 1));
      if (b && e.key === 'a') action.mutate({ id: b._id, action: 'approve' });
      if (b && e.key === 'r') action.mutate({ id: b._id, action: 'reject' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [items, focus, action]);

  if (isLoading)
    return (
      <Panel padded={false}>
        <SkeletonRows />
      </Panel>
    );
  if (!items.length)
    return (
      <Empty art="check" title="Inbox zero">
        No booking requests are waiting for approval.
      </Empty>
    );
  return (
    <>
      <p className="mb-3 text-[12.5px] text-muted">
        <span className="font-mono">J</span>/<span className="font-mono">K</span> to move · <span className="font-mono">A</span> approve · <span className="font-mono">R</span> decline
      </p>
      <div className="overflow-hidden rounded-lg border border-line bg-surface">
        {items.map((b, i) => (
          <div key={b._id} onMouseEnter={() => setFocus(i)} className={cn('flex items-center gap-4 border-b border-line px-4 py-3 last:border-0', focus === i && 'bg-surface-2')}>
            <Avatar name={b.user.name} />
            <button onClick={() => onOpen(b)} className="min-w-0 flex-1 text-left">
              <span className="block truncate text-[13.5px]">
                <b className="font-medium">{b.user.name}</b> wants <b className="font-medium">{b.equipment.name}</b>
              </span>
              <span className="block truncate text-[12.5px] text-muted">
                {fmtWhen(b.start)} · {duration(b.start, b.end)} · {b.purpose || 'No purpose given'}
                {b.user.reliability !== undefined && b.user.reliability < 90 && <span className="text-warn"> · reliability {b.user.reliability}%</span>}
              </span>
            </button>
            <Button size="sm" variant="ghost" onClick={() => action.mutate({ id: b._id, action: 'reject' })}>
              <X className="size-3.5" /> Decline
            </Button>
            <Button size="sm" variant="primary" onClick={() => action.mutate({ id: b._id, action: 'approve' })}>
              <Check className="size-3.5" /> Approve
            </Button>
          </div>
        ))}
      </div>
    </>
  );
}

function BookingDrawer({ booking, onClose }: { booking: Booking | null; onClose: () => void }) {
  const { me, can } = useSession();
  const action = useBookingAction();
  const [note, setNote] = useState('');
  const b = booking;
  const mine = b?.user._id === me?.user.id;
  const run = (a: 'approve' | 'reject' | 'cancel' | 'checkin' | 'checkout') =>
    b &&
    action.mutate(
      { id: b._id, action: a, note: note || undefined },
      {
        onSuccess: () => {
          setNote('');
          onClose();
        },
      },
    );

  return (
    <Drawer
      open={!!b}
      onOpenChange={(v) => !v && onClose()}
      title={b?.equipment.name}
      subtitle={b && <Specimen>{b.equipment.assetTag}</Specimen>}
      footer={
        b && (
          <>
            {['pending', 'approved'].includes(b.status) && (mine || can('booking:manage')) && (
              <Button variant="danger" onClick={() => run('cancel')} loading={action.isPending && action.variables?.action === 'cancel'}>
                Cancel booking
              </Button>
            )}
            {b.status === 'pending' && can('booking:approve') && (
              <>
                <Button onClick={() => run('reject')}>Decline</Button>
                <Button variant="primary" onClick={() => run('approve')}>
                  Approve
                </Button>
              </>
            )}
            {canCheckIn(b) && mine && (
              <Button variant="accent" onClick={() => run('checkin')}>
                Check in
              </Button>
            )}
            {b.status === 'checked_in' && (mine || can('booking:manage')) && (
              <Button variant="primary" onClick={() => run('checkout')}>
                Check out
              </Button>
            )}
          </>
        )
      }
    >
      {b && (
        <div className="grid gap-6">
          <div className="flex items-center gap-3">
            <Avatar name={b.user.name} size={36} />
            <div>
              <div className="text-[14px] font-medium">{b.user.name}</div>
              <div className="text-[12.5px] text-muted">{b.user.email}</div>
            </div>
            <StatusBadge status={b.status} className="ml-auto" />
          </div>
          <KeyValue
            items={[
              ['When', `${fmtDate(b.start, 'EEEE d MMMM')}, ${fmtTime(b.start)}–${fmtTime(b.end)}`],
              ['Duration', duration(b.start, b.end)],
              ['Purpose', b.purpose || '—'],
              ['Project', b.project ? `${b.project.code} · ${b.project.name}` : '—'],
              ...(b.checkedInAt ? ([['Checked in', fmtTime(b.checkedInAt)]] as [string, string][]) : []),
              ...(b.checkedOutAt ? ([['Checked out', fmtTime(b.checkedOutAt)]] as [string, string][]) : []),
              ...(b.decisionNote ? ([['Manager note', b.decisionNote]] as [string, string][]) : []),
              ...(b.cancelReason ? ([['Cancel reason', b.cancelReason]] as [string, string][]) : []),
              ...(b.seriesId ? ([['Series', 'Part of a weekly series']] as [string, string][]) : []),
            ]}
          />
          {(['pending', 'approved'].includes(b.status) && (mine || can('booking:manage') || can('booking:approve'))) && (
            <div>
              <label className="mb-1.5 block text-[12.5px] font-medium text-ink-2">Note (optional)</label>
              <Textarea rows={2} className="min-h-0" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Shown to the person who booked" />
            </div>
          )}
          <Link href={`/equipment/${b.equipment._id}`} className="text-[13px] text-muted underline decoration-line-2 underline-offset-4 hover:text-ink">
            Open instrument →
          </Link>
        </div>
      )}
    </Drawer>
  );
}

export default function Page() {
  return (
    <Suspense>
      <BookingsPage />
    </Suspense>
  );
}
