'use client';
import { use, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ArrowLeft, NotePencil } from '@phosphor-icons/react';
import { api, patch, post } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { Project } from '@/lib/types';
import { ago, fmtDate, fmtWhen, num } from '@/lib/utils';
import { Avatar, Empty, KeyValue, Meter, Panel, Readout, Skeleton } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/form';
import { Specimen, StatusBadge } from '@/components/ui/badge';

type Detail = Project & {
  bookings: { _id: string; start: string; end: string; status: string; equipment: { name: string }; user: { name: string } }[];
  samples: { _id: string; code: string; type: string; status: string }[];
  notes: { _id: string; title: string; body: string; createdAt: string; author: { name: string } }[];
  costs: { instrumentHours: number; instrumentCost: number; reagentCost: number; total: number; byInstrument: { name: string; hours: number; cost: number }[]; byReagent: { name: string; unit: string; used: number; cost: number }[] };
};

export default function ProjectDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { me, can } = useSession();
  const qc = useQueryClient();
  const { data: p, isLoading, error } = useQuery({ queryKey: ['project', id], queryFn: () => api<Detail>(`/projects/${id}`) });
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const addNote = useMutation({
    mutationFn: () => post(`/projects/${id}/notes`, { title, body }),
    onSuccess: () => {
      setTitle('');
      setBody('');
      toast.success('Note added');
      qc.invalidateQueries({ queryKey: ['project', id] });
    },
  });
  const setStatus = useMutation({
    mutationFn: (status: string) => patch(`/projects/${id}`, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['project', id] }),
  });

  if (error) return <Empty art="search" title="Project not found" />;
  if (isLoading || !p) return <Skeleton className="h-96" />;
  const isMember = p.members.some((m) => m._id === me?.user.id) || p.lead._id === me?.user.id;
  const canEdit = p.lead._id === me?.user.id || can('lab:manage');
  const spent = p.budget ? (p.costs.total / p.budget) * 100 : 0;

  return (
    <>
      <Link href="/projects" className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-ink">
        <ArrowLeft className="size-3.5" /> Projects
      </Link>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-3xl">
          <div className="mb-2 flex items-center gap-2">
            <Specimen>{p.code}</Specimen>
            <StatusBadge status={p.status} />
            {p.funding && <span className="text-[12.5px] text-muted">{p.funding}</span>}
          </div>
          <h1 className="font-serif text-[38px] leading-[1.05] tracking-[-0.015em]">{p.name}</h1>
          <p className="mt-2 text-[14px] leading-relaxed text-ink-2">{p.summary}</p>
        </div>
        {canEdit && (
          <Select value={p.status} onChange={(e) => setStatus.mutate(e.target.value)} className="w-[150px]">
            <option value="planning">Planning</option>
            <option value="active">Active</option>
            <option value="paused">Paused</option>
            <option value="completed">Completed</option>
          </Select>
        )}
      </div>

      <section className="mb-6 grid grid-cols-2 overflow-hidden rounded-lg border border-line bg-surface md:grid-cols-4 [&>*]:border-line max-md:[&>*:nth-child(-n+2)]:border-b md:[&>*:not(:last-child)]:border-r">
        <Readout label="Instrument time" value={p.costs.instrumentHours} unit="h" />
        <Readout label="Instrument cost" value={Math.round(p.costs.instrumentCost)} unit="ETB" />
        <Readout label="Reagents used" value={Math.round(p.costs.reagentCost)} unit="ETB" />
        <Readout label="Total spent" value={Math.round(p.costs.total)} unit="ETB" tone={spent > 90 ? 'danger' : undefined} note={p.budget ? `${num(spent, 1)}% of ${num(p.budget)} ETB budget` : 'No budget set'} />
      </section>
      {p.budget > 0 && <Meter value={spent} tone={spent > 90 ? 'danger' : spent > 70 ? 'warn' : 'accent'} className="-mt-3 mb-6" />}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-6">
          <Panel title="Lab notebook" action={<NotePencil className="size-4 text-faint" />}>
            {isMember && (
              <div className="mb-5 grid gap-2 rounded-md border border-line bg-surface-2/40 p-3">
                <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Entry title — e.g. Run 14: annealing gradient 56–64 °C" />
                <Textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Observations, deviations, results…" />
                <div className="flex justify-end">
                  <Button size="sm" variant="primary" loading={addNote.isPending} disabled={title.length < 2} onClick={() => addNote.mutate()}>
                    Add entry
                  </Button>
                </div>
              </div>
            )}
            {!p.notes.length ? (
              <p className="text-[13px] text-muted">No entries yet.</p>
            ) : (
              <div className="grid gap-5">
                {p.notes.map((n) => (
                  <article key={n._id} className="border-l-2 border-line-2 pl-4">
                    <h4 className="text-[14px] font-medium">{n.title}</h4>
                    <div className="mt-0.5 text-[12px] text-faint">
                      {n.author.name} · {ago(n.createdAt)}
                    </div>
                    {n.body && <p className="mt-2 whitespace-pre-wrap text-[13px] leading-relaxed text-ink-2">{n.body}</p>}
                  </article>
                ))}
              </div>
            )}
          </Panel>

          <Panel title="Instrument time" padded={false}>
            {!p.bookings.length ? (
              <p className="px-4 py-6 text-[13px] text-muted">No sessions charged yet.</p>
            ) : (
              <ul className="scrollbar-thin max-h-[360px] divide-y divide-line overflow-y-auto">
                {p.bookings.map((b) => (
                  <li key={b._id} className="flex items-center gap-3 px-4 py-2.5 text-[13px]">
                    <span className="w-[130px] shrink-0 font-mono text-[12px] text-muted">{fmtWhen(b.start)}</span>
                    <span className="min-w-0 flex-1 truncate">
                      {b.equipment.name} <span className="text-muted">· {b.user.name}</span>
                    </span>
                    <StatusBadge status={b.status} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-6">
          <Panel title="Team">
            <ul className="grid gap-2.5">
              {p.members.map((m) => (
                <li key={m._id} className="flex items-center gap-2.5 text-[13px]">
                  <Avatar name={m.name} size={28} />
                  <div className="min-w-0">
                    <div className="truncate font-medium">
                      {m.name} {m._id === p.lead._id && <span className="ml-1 text-[11px] font-normal uppercase tracking-wider text-accent">lead</span>}
                    </div>
                    <div className="truncate text-[12px] text-muted">{m.title}</div>
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Cost breakdown">
            <h4 className="mb-2 text-[11.5px] font-medium uppercase tracking-[0.08em] text-faint">Instruments</h4>
            <CostRows rows={p.costs.byInstrument.map((r) => [r.name, `${r.hours} h`, r.cost])} />
            <h4 className="mb-2 mt-5 text-[11.5px] font-medium uppercase tracking-[0.08em] text-faint">Reagents</h4>
            <CostRows rows={p.costs.byReagent.map((r) => [r.name, `${num(r.used, 1)} ${r.unit}`, r.cost])} />
          </Panel>
          <Panel title="Details">
            <KeyValue
              items={[
                ['Start', fmtDate(p.startDate)],
                ['End', fmtDate(p.endDate)],
                ['Budget', p.budget ? `${num(p.budget)} ETB` : '—'],
                ['Samples', `${p.samples.length}`],
              ]}
            />
            {!!p.samples.length && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {p.samples.slice(0, 12).map((s) => (
                  <Link key={s._id} href={`/samples/${s._id}`}>
                    <Specimen className="hover:border-ink">{s.code}</Specimen>
                  </Link>
                ))}
                {p.samples.length > 12 && <Link href={`/samples?project=${p._id}`} className="text-[12px] text-muted">+{p.samples.length - 12} more</Link>}
              </div>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}

function CostRows({ rows }: { rows: [string, string, number][] }) {
  if (!rows.length) return <p className="text-[12.5px] text-muted">Nothing yet.</p>;
  const max = Math.max(...rows.map((r) => r[2]), 1);
  return (
    <ul className="grid gap-2">
      {rows.slice(0, 6).map(([name, qty, cost]) => (
        <li key={name} className="text-[12.5px]">
          <div className="flex justify-between gap-2">
            <span className="truncate">{name}</span>
            <span className="shrink-0 font-mono">{num(Math.round(cost))} ETB</span>
          </div>
          <div className="mt-1 flex items-center gap-2">
            <Meter value={cost} max={max} className="flex-1" />
            <span className="w-16 shrink-0 text-right font-mono text-[11px] text-faint">{qty}</span>
          </div>
        </li>
      ))}
    </ul>
  );
}
