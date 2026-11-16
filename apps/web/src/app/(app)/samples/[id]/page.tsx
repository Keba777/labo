'use client';
import { use, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { toast } from 'sonner';
import { ArrowLeft, ArrowsLeftRight, GitFork, QrCode, Trash } from '@phosphor-icons/react';
import { ApiError, api, post } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { Location, Sample } from '@/lib/types';
import { cellLabel, cn, fmtDate, fmtWhen } from '@/lib/utils';
import { Empty, KeyValue, Panel, Skeleton } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { Badge, Specimen, StatusBadge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/overlay';
import { QrLabel } from '@/components/equipment/qr-label';
import { BoxGrid, type GridSample } from '@/components/samples/box-grid';

type Custody = { _id: string; action: string; from?: string; to?: string; note?: string; createdAt: string; user?: { name: string } };
type Child = { _id: string; code: string; type: string; status: string; volume?: number; unit: string; position: string | null; box?: { path: string } };
type Detail = Sample & { custody: Custody[]; children: Child[] };

const ACTION_LABEL: Record<string, string> = { registered: 'Registered', moved: 'Moved', aliquoted: 'Aliquoted', checked_out: 'Checked out', returned: 'Returned to storage', disposed: 'Disposed', updated: 'Status changed' };

export default function SampleDetail({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can, lab } = useSession();
  const qc = useQueryClient();
  const { data: s, isLoading, error } = useQuery({ queryKey: ['sample', id], queryFn: () => api<Detail>(`/samples/${id}`) });
  const { data: grid } = useQuery({
    queryKey: ['box', s?.box?._id],
    queryFn: () => api<{ samples: GridSample[] }>(`/locations/${s!.box!._id}/grid`),
    enabled: !!s?.box,
  });
  const [dialog, setDialog] = useState<'move' | 'aliquot' | 'dispose' | 'qr' | null>(null);
  const status = useMutation({
    mutationFn: (v: { status: string; note?: string }) => post(`/samples/${id}/status`, v),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['sample', id] });
      qc.invalidateQueries({ queryKey: ['box'] });
      qc.invalidateQueries({ queryKey: ['samples'] });
    },
  });

  if (error) return <Empty art="search" title="Sample not found" />;
  if (isLoading || !s) return <Skeleton className="h-96" />;
  const live = ['stored', 'in_use'].includes(s.status);
  const write = can('sample:write');
  const types = Array.from(new Set(grid?.samples.map((x) => x.type) ?? [])).sort();

  return (
    <>
      <Link href="/samples" className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-ink">
        <ArrowLeft className="size-3.5" /> Samples
      </Link>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2">
            <Specimen className="text-[13px]">{s.code}</Specimen>
            <StatusBadge status={s.status} />
            {s.parent && <Badge>Aliquot</Badge>}
          </div>
          <h1 className="font-serif text-[38px] leading-[1.05] tracking-[-0.015em]">{s.type}</h1>
          <p className="mt-1.5 text-[13.5px] text-muted">{s.name || s.source || 'No description'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => setDialog('qr')}>
            <QrCode className="size-4" /> Label
          </Button>
          {write && live && (
            <>
              <Button onClick={() => setDialog('move')}>
                <ArrowsLeftRight className="size-4" /> Move
              </Button>
              <Button onClick={() => setDialog('aliquot')}>
                <GitFork className="size-4" /> Aliquot
              </Button>
              {s.status === 'stored' ? (
                <Button variant="primary" loading={status.isPending} onClick={() => status.mutate({ status: 'in_use' }, { onSuccess: () => toast.success(`${s.code} checked out`) })}>
                  Check out
                </Button>
              ) : (
                <Button variant="primary" loading={status.isPending} onClick={() => status.mutate({ status: 'stored' }, { onSuccess: () => toast.success(`${s.code} returned`) })}>
                  Return to storage
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-6">
          <Panel title="Chain of custody">
            <ol className="relative">
              {s.custody.map((c, i) => (
                <motion.li key={c._id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }} className="relative grid grid-cols-[20px_1fr] gap-3 pb-5 last:pb-0">
                  {i < s.custody.length - 1 && <span className="absolute left-[9px] top-5 h-[calc(100%-12px)] w-px bg-line-2" />}
                  <span className={cn('mt-1 grid size-[19px] place-items-center rounded-full border-2 bg-surface', i === 0 ? 'border-accent' : 'border-line-2')}>
                    {i === 0 && <span className="size-[7px] rounded-full bg-accent" />}
                  </span>
                  <div>
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-[13.5px] font-medium">{ACTION_LABEL[c.action] ?? c.action}</span>
                      <span className="font-mono text-[11.5px] text-faint">{fmtWhen(c.createdAt)}</span>
                    </div>
                    {(c.from || c.to) && (
                      <div className="mt-0.5 text-[12.5px] text-ink-2">
                        {c.from && <span className="text-muted">{c.from}</span>}
                        {c.from && c.to && <span className="mx-1.5 text-faint">→</span>}
                        {c.to && <span>{c.to}</span>}
                      </div>
                    )}
                    {c.note && <div className="mt-0.5 text-[12.5px] italic text-muted">“{c.note}”</div>}
                    <div className="mt-0.5 text-[12px] text-faint">by {c.user?.name ?? 'system'}</div>
                  </div>
                </motion.li>
              ))}
            </ol>
          </Panel>

          {(s.parent || s.children.length > 0) && (
            <Panel title="Lineage">
              <div className="grid gap-2 text-[13px]">
                {s.parent && (
                  <Link href={`/samples/${s.parent._id}`} className="flex items-center gap-2 text-muted hover:text-ink">
                    <span className="text-[11.5px] uppercase tracking-wider text-faint">Parent</span>
                    <Specimen>{s.parent.code}</Specimen> {s.parent.type}
                  </Link>
                )}
                <div className="flex items-center gap-2 pl-4">
                  <span className="text-faint">└</span>
                  <Specimen className="border-accent text-accent">{s.code}</Specimen>
                  <span className="text-muted">this sample</span>
                </div>
                {s.children.map((c) => (
                  <Link key={c._id} href={`/samples/${c._id}`} className="flex items-center gap-2 pl-10 hover:text-ink">
                    <span className="text-faint">└</span>
                    <Specimen>{c.code}</Specimen>
                    <span className="text-muted">
                      {c.volume} {c.unit} · {c.position ?? 'unplaced'}
                    </span>
                    <StatusBadge status={c.status} className="ml-auto" />
                  </Link>
                ))}
              </div>
            </Panel>
          )}
        </div>

        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-6">
          <Panel title="Where it is">
            {s.box ? (
              <>
                <div className="mb-3 text-[13px]">
                  <span className="text-muted">{s.box.path}</span> · <span className="font-mono font-medium">{s.position}</span>
                </div>
                <div className="overflow-x-auto">
                  <BoxGrid rows={s.box.grid?.rows ?? 9} cols={s.box.grid?.cols ?? 9} samples={grid?.samples ?? []} types={types} highlight={s._id} size="sm" />
                </div>
                <Link href={`/storage?box=${s.box._id}`} className="mt-3 inline-block text-[12.5px] text-muted underline decoration-line-2 underline-offset-4 hover:text-ink">
                  Open box →
                </Link>
              </>
            ) : (
              <p className="text-[13px] text-muted">{live ? 'Not placed in a box.' : `This sample is ${s.status}.`}</p>
            )}
          </Panel>
          <Panel title="Details">
            <KeyValue
              items={[
                ['Volume', s.volume != null ? `${s.volume} ${s.unit}` : '—'],
                ['Source', s.source || '—'],
                ['Project', s.project ? <Link key="p" href={`/projects/${s.project._id}`} className="hover:underline">{s.project.code} · {s.project.name}</Link> : '—'],
                ['Owner', s.owner?.name ?? '—'],
                ['Collected', s.collectedAt ? `${fmtDate(s.collectedAt)}${s.collectedBy ? ` by ${s.collectedBy.name}` : ''}` : '—'],
                ['Tags', s.tags.length ? s.tags.join(', ') : '—'],
              ]}
            />
            {s.notes && <p className="mt-4 border-t border-line pt-3 text-[13px] text-ink-2">{s.notes}</p>}
            {write && live && (
              <Button variant="ghost" size="sm" className="mt-4 text-danger" onClick={() => setDialog('dispose')}>
                <Trash className="size-3.5" /> Dispose…
              </Button>
            )}
          </Panel>
        </div>
      </div>

      <MoveDialog open={dialog === 'move'} onClose={() => setDialog(null)} sample={s} />
      <AliquotDialog open={dialog === 'aliquot'} onClose={() => setDialog(null)} sample={s} />
      <DisposeDialog open={dialog === 'dispose'} onClose={() => setDialog(null)} onConfirm={(note) => status.mutate({ status: 'disposed', note }, { onSuccess: () => { toast.success(`${s.code} disposed`); setDialog(null); } })} pending={status.isPending} />
      <QrLabel open={dialog === 'qr'} onOpenChange={(v) => !v && setDialog(null)} code={s.code} title={s.type} subtitle={`${lab?.code} · ${s.position ? `${s.box?.name} ${s.position}` : s.name}`} />
    </>
  );
}

function MoveDialog({ open, onClose, sample }: { open: boolean; onClose: () => void; sample: Detail }) {
  const qc = useQueryClient();
  const { data: locs } = useQuery({ queryKey: ['locations'], queryFn: () => api<{ items: Location[] }>('/locations'), enabled: open });
  const [box, setBox] = useState('');
  const [cell, setCell] = useState<{ row: number; col: number } | null>(null);
  const [note, setNote] = useState('');
  const { data: grid } = useQuery({ queryKey: ['box', box], queryFn: () => api<{ box: Location; samples: GridSample[] }>(`/locations/${box}/grid`), enabled: open && !!box });
  const save = useMutation({
    mutationFn: () => post<{ to: string }>(`/samples/${sample._id}/move`, { box, row: cell?.row, col: cell?.col, note: note || undefined }),
    onSuccess: (r) => {
      toast.success(`Moved to ${r.to}`);
      for (const k of ['sample', 'box', 'samples', 'locations']) qc.invalidateQueries({ queryKey: [k] });
      onClose();
      setCell(null);
      setNote('');
    },
  });
  const types = Array.from(new Set(grid?.samples.map((x) => x.type) ?? [])).sort();
  return (
    <Modal open={open} onOpenChange={(v) => !v && onClose()} width="max-w-[560px]" title={`Move ${sample.code}`} description="Pick a box, then click an empty cell — or leave it to take the first free one." footer={<Button variant="primary" loading={save.isPending} disabled={!box} onClick={() => save.mutate()}>Move{cell && ` to ${cellLabel(cell.row, cell.col)}`}</Button>}>
      <div className="grid gap-3">
        <Select value={box} onChange={(e) => { setBox(e.target.value); setCell(null); }}>
          <option value="">Choose a box…</option>
          {locs?.items.filter((l) => l.type === 'box').map((b) => (
            <option key={b._id} value={b._id}>
              {b.path}
            </option>
          ))}
        </Select>
        {grid && (
          <div className="overflow-x-auto">
            <BoxGrid
              rows={grid.box.grid?.rows ?? 9}
              cols={grid.box.grid?.cols ?? 9}
              samples={grid.samples}
              types={types}
              size="sm"
              highlight={sample._id}
              selected={cell ? `${cell.row}:${cell.col}` : null}
              onSelect={(s, c) => !s && setCell(c)}
            />
          </div>
        )}
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Reason (optional)" />
      </div>
    </Modal>
  );
}

function AliquotDialog({ open, onClose, sample }: { open: boolean; onClose: () => void; sample: Detail }) {
  const qc = useQueryClient();
  const [count, setCount] = useState('4');
  const [volume, setVolume] = useState('');
  const [err, setErr] = useState('');
  const total = Number(count) * Number(volume);
  const save = useMutation({
    meta: { silent: true },
    mutationFn: () => post<{ items: Sample[] }>(`/samples/${sample._id}/aliquot`, { count: Number(count), volume: Number(volume) }),
    onSuccess: (r) => {
      toast.success(`${r.items.length} aliquots created`, { description: r.items.map((c) => c.code).join(', ') });
      for (const k of ['sample', 'box', 'samples']) qc.invalidateQueries({ queryKey: [k] });
      onClose();
      setErr('');
    },
    onError: (e) => setErr(e instanceof ApiError ? e.message : 'Failed'),
  });
  return (
    <Modal open={open} onOpenChange={(v) => !v && onClose()} title={`Aliquot ${sample.code}`} description="Children get their own codes, inherit the project and are placed in free cells of the same box." footer={<Button variant="primary" loading={save.isPending} disabled={!(total > 0)} onClick={() => save.mutate()}>Create aliquots</Button>}>
      <div className="grid gap-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Number of tubes">
            <Input type="number" min={1} max={24} value={count} onChange={(e) => setCount(e.target.value)} />
          </Field>
          <Field label={`Volume each (${sample.unit})`}>
            <Input type="number" value={volume} onChange={(e) => setVolume(e.target.value)} autoFocus />
          </Field>
        </div>
        {sample.volume != null && total > 0 && (
          <p className={cn('text-[12.5px]', total > sample.volume ? 'text-danger' : 'text-muted')}>
            Uses {total} of {sample.volume} {sample.unit}; {Math.max(0, sample.volume - total)} {sample.unit} stays in the parent.
          </p>
        )}
        {err && <p className="text-[13px] text-danger">{err}</p>}
      </div>
    </Modal>
  );
}

function DisposeDialog({ open, onClose, onConfirm, pending }: { open: boolean; onClose: () => void; onConfirm: (note: string) => void; pending: boolean }) {
  const [note, setNote] = useState('');
  return (
    <Modal open={open} onOpenChange={(v) => !v && onClose()} title="Dispose of sample" description="This is permanent and is recorded in the custody chain and audit trail." footer={<Button variant="danger" loading={pending} disabled={note.length < 3} onClick={() => onConfirm(note)}>Dispose</Button>}>
      <Field label="Reason">
        <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Contaminated, past retention period…" autoFocus />
      </Field>
    </Modal>
  );
}
