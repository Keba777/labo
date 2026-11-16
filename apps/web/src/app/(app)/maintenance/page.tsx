'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DndContext, PointerSensor, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { toast } from 'sonner';
import { LockSimple, Plus } from '@phosphor-icons/react';
import { ApiError, api, patch } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { Person, Ticket } from '@/lib/types';
import { ago, cn, fmtDate } from '@/lib/utils';
import { Avatar, Empty, KeyValue, PageHeader, Skeleton } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { Field, Select, Textarea } from '@/components/ui/form';
import { Badge, Specimen, StatusBadge } from '@/components/ui/badge';
import { Drawer } from '@/components/ui/overlay';
import { ReportFault } from '@/components/equipment/report-fault';

const COLS: { id: Ticket['status']; label: string }[] = [
  { id: 'open', label: 'Open' },
  { id: 'in_progress', label: 'In progress' },
  { id: 'waiting_parts', label: 'Waiting for parts' },
  { id: 'resolved', label: 'Resolved' },
];
const PRIORITY_TONE = { low: 'neutral', medium: 'info', high: 'warn', critical: 'danger' } as const;

export default function MaintenancePage() {
  const { lab, can } = useSession();
  const qc = useQueryClient();
  const write = can('maintenance:write');
  const [report, setReport] = useState(false);
  const [open, setOpen] = useState<Ticket | null>(null);
  const [resolveFor, setResolveFor] = useState<Ticket | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ['maintenance', lab?.id], queryFn: () => api<{ items: Ticket[] }>('/maintenance') });
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const move = useMutation({
    mutationFn: ({ t, status }: { t: Ticket; status: Ticket['status'] }) => patch(`/maintenance/${t._id}`, { status }),
    onMutate: async ({ t, status }) => {
      await qc.cancelQueries({ queryKey: ['maintenance', lab?.id] });
      const prev = qc.getQueryData<{ items: Ticket[] }>(['maintenance', lab?.id]);
      if (prev) qc.setQueryData(['maintenance', lab?.id], { items: prev.items.map((x) => (x._id === t._id ? { ...x, status } : x)) });
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(['maintenance', lab?.id], ctx.prev),
    onSettled: () => {
      qc.invalidateQueries({ queryKey: ['maintenance'] });
      qc.invalidateQueries({ queryKey: ['equipment'] });
    },
  });

  const cols = useMemo(() => {
    const m = new Map<string, Ticket[]>(COLS.map((c) => [c.id, []]));
    const cutoff = Date.now() - 30 * 86_400_000;
    for (const t of data?.items ?? []) if (t.status !== 'resolved' || new Date(t.updatedAt).getTime() > cutoff) m.get(t.status)?.push(t);
    return m;
  }, [data]);

  const onEnd = (e: DragEndEvent) => {
    const t = e.active.data.current?.ticket as Ticket | undefined;
    const to = e.over?.id as Ticket['status'] | undefined;
    if (!t || !to || t.status === to) return;
    if (to === 'resolved' && !t.resolution) return setResolveFor(t);
    move.mutate({ t, status: to });
  };

  return (
    <>
      <PageHeader
        title="Maintenance"
        description={write ? 'Drag tickets across the board. Resolving a blocking ticket puts the instrument back into service.' : 'Faults you have reported and their progress.'}
        actions={
          <Button variant="primary" onClick={() => setReport(true)}>
            <Plus className="size-4" /> {write ? 'New ticket' : 'Report a fault'}
          </Button>
        }
      />
      {isLoading ? (
        <div className="grid gap-3 md:grid-cols-4">
          {COLS.map((c) => (
            <Skeleton key={c.id} className="h-80" />
          ))}
        </div>
      ) : !data?.items.length ? (
        <Empty art="check" title="No tickets">
          Everything is running.
        </Empty>
      ) : (
        <DndContext sensors={sensors} onDragEnd={onEnd}>
          <div className="grid gap-3 overflow-x-auto md:grid-cols-4">
            {COLS.map((c) => (
              <Column key={c.id} id={c.id} label={c.label} items={cols.get(c.id) ?? []} draggable={write} onOpen={setOpen} />
            ))}
          </div>
        </DndContext>
      )}
      <ReportFault open={report} onOpenChange={setReport} />
      <TicketDrawer ticket={open} onClose={() => setOpen(null)} />
      <TicketDrawer ticket={resolveFor} onClose={() => setResolveFor(null)} resolving />
    </>
  );
}

function Column({ id, label, items, draggable, onOpen }: { id: string; label: string; items: Ticket[]; draggable: boolean; onOpen: (t: Ticket) => void }) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <section ref={setNodeRef} className={cn('flex min-h-[420px] min-w-[240px] flex-col rounded-lg border border-line bg-surface-2/40 transition-colors', isOver && 'border-accent bg-accent-soft/40')}>
      <header className="flex items-center justify-between px-3 py-2.5">
        <h2 className="text-[12px] font-medium uppercase tracking-[0.08em] text-muted">{label}</h2>
        <span className="font-mono text-[11.5px] text-faint">{items.length}</span>
      </header>
      <div className="grid content-start gap-2 px-2 pb-2">
        {items.map((t) => (
          <Card key={t._id} t={t} draggable={draggable} onOpen={() => onOpen(t)} />
        ))}
      </div>
    </section>
  );
}

function Card({ t, draggable, onOpen }: { t: Ticket; draggable: boolean; onOpen: () => void }) {
  const { setNodeRef, listeners, attributes, transform, isDragging } = useDraggable({ id: t._id, data: { ticket: t }, disabled: !draggable });
  return (
    <article
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      onClick={onOpen}
      style={transform ? { transform: `translate(${transform.x}px, ${transform.y}px) rotate(1.5deg)` } : undefined}
      className={cn(
        'cursor-pointer rounded-md border border-line bg-surface p-3 text-left outline-none transition-shadow',
        isDragging && 'z-20 shadow-[0_12px_28px_-8px_rgba(0,0,0,0.3)]',
        t.priority === 'critical' && t.status !== 'resolved' && 'border-l-2 border-l-danger',
      )}
    >
      <div className="flex items-center gap-2">
        <span className="font-mono text-[11px] text-faint">{t.code}</span>
        <Badge tone={PRIORITY_TONE[t.priority]} className="ml-auto">
          {t.priority}
        </Badge>
      </div>
      <h3 className="mt-1.5 text-[13px] font-medium leading-snug">{t.title}</h3>
      <div className="mt-1 flex items-center gap-1.5 text-[12px] text-muted">
        {t.blocksEquipment && t.status !== 'resolved' && <LockSimple className="size-3 text-danger" />}
        <span className="truncate">{t.equipment.name}</span>
      </div>
      <div className="mt-2.5 flex items-center justify-between text-[11.5px] text-faint">
        <span>{t.type}</span>
        <span className="flex items-center gap-1.5">
          {ago(t.updatedAt)}
          {t.assignedTo && <Avatar name={t.assignedTo.name} size={18} />}
        </span>
      </div>
    </article>
  );
}

function TicketDrawer({ ticket, onClose, resolving }: { ticket: Ticket | null; onClose: () => void; resolving?: boolean }) {
  const qc = useQueryClient();
  const { can } = useSession();
  const write = can('maintenance:write');
  const { data: people } = useQuery({ queryKey: ['users'], queryFn: () => api<{ items: Person[] }>('/users'), enabled: !!ticket && write });
  const [resolution, setResolution] = useState('');
  const [err, setErr] = useState('');
  const save = useMutation({
    meta: { silent: true },
    mutationFn: (body: Record<string, unknown>) => patch(`/maintenance/${ticket!._id}`, body),
    onSuccess: (_r, body) => {
      if (body.status === 'resolved') toast.success(`${ticket!.code} resolved`);
      qc.invalidateQueries({ queryKey: ['maintenance'] });
      qc.invalidateQueries({ queryKey: ['equipment'] });
      if (body.status) {
        onClose();
        setResolution('');
      }
      setErr('');
    },
    onError: (e) => setErr(e instanceof ApiError ? (e.fields.resolution ?? e.message) : 'Failed'),
  });
  const t = ticket;
  return (
    <Drawer
      open={!!t}
      onOpenChange={(v) => !v && onClose()}
      title={t?.title}
      subtitle={t && <Specimen>{t.code}</Specimen>}
      footer={
        t &&
        write &&
        t.status !== 'resolved' && (
          <Button variant="primary" loading={save.isPending} onClick={() => save.mutate({ status: 'resolved', resolution: resolution || undefined })}>
            Mark resolved
          </Button>
        )
      }
    >
      {t && (
        <div className="grid gap-5">
          {resolving && <p className="rounded-md border border-info/25 bg-info-soft px-3 py-2 text-[12.5px] text-info">Describe what was done to resolve this ticket.</p>}
          <div className="flex items-center gap-2">
            <StatusBadge status={t.status} />
            <Badge tone={PRIORITY_TONE[t.priority]}>{t.priority}</Badge>
            {t.blocksEquipment && <Badge tone="danger">Blocks instrument</Badge>}
          </div>
          {t.description && <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-ink-2">{t.description}</p>}
          <KeyValue
            items={[
              ['Instrument', <Link key="e" href={`/equipment/${t.equipment._id}`} className="hover:underline">{t.equipment.name}</Link>],
              ['Type', t.type],
              ['Reported', `${fmtDate(t.createdAt)} by ${t.reportedBy?.name ?? '—'}`],
              ...(t.resolution ? ([['Resolution', t.resolution]] as [string, string][]) : []),
            ]}
          />
          {write && t.status !== 'resolved' && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Assignee">
                  <Select value={t.assignedTo?._id ?? ''} onChange={(e) => save.mutate({ assignedTo: e.target.value || null })}>
                    <option value="">Unassigned</option>
                    {people?.items
                      .filter((p) => ['technician', 'manager', 'admin'].includes(p.role))
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                  </Select>
                </Field>
                <Field label="Status">
                  <Select value={t.status} onChange={(e) => e.target.value !== 'resolved' && save.mutate({ status: e.target.value })}>
                    {COLS.filter((c) => c.id !== 'resolved').map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
              <Field label="Resolution" error={err}>
                <Textarea rows={3} value={resolution} onChange={(e) => setResolution(e.target.value)} placeholder="Replaced lid latch spring; ran test plate — OK." autoFocus={resolving} />
              </Field>
            </>
          )}
        </div>
      )}
    </Drawer>
  );
}
