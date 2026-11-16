'use client';
import { use, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Area, AreaChart, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { ArrowLeft, Drop, Package, QrCode, Warning } from '@phosphor-icons/react';
import { ApiError, api, post } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { InventoryItem, Location, Lot, Project } from '@/lib/types';
import { cn, daysUntil, fmtDate, fmtWhen, num } from '@/lib/utils';
import { CATEGORY_LABEL, STORAGE_LABEL } from '@/lib/labels';
import { Empty, KeyValue, Meter, Panel, Readout, Skeleton } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { Badge, Specimen, StatusBadge } from '@/components/ui/badge';
import { Hazard, GHS_LABEL } from '@/components/ui/hazard';
import { Modal } from '@/components/ui/overlay';
import { QrLabel } from '@/components/equipment/qr-label';

type Movement = { _id: string; type: string; quantity: number; balanceAfter: number; createdAt: string; note: string; user?: { name: string }; project?: { code: string }; lot?: { lotNumber: string } };
type Detail = InventoryItem & { lots: Lot[]; movements: Movement[]; warnings: string[]; consumption: { week: string; used: number }[] };

export default function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { can, lab } = useSession();
  const { data: i, isLoading, error } = useQuery({ queryKey: ['inventory-item', id], queryFn: () => api<Detail>(`/inventory/${id}`) });
  const [receive, setReceive] = useState(false);
  const [move, setMove] = useState<{ lot: Lot; type: 'consume' | 'dispose' | 'adjust' } | null>(null);
  const [qr, setQr] = useState(false);

  if (error) return <Empty art="search" title="Item not found" />;
  if (isLoading || !i) return <Skeleton className="h-96" />;

  const active = i.lots.filter((l) => l.status === 'active');
  const tech = can('inventory:write');

  return (
    <>
      <Link href="/inventory" className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-ink">
        <ArrowLeft className="size-3.5" /> Inventory
      </Link>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Specimen>{i.sku}</Specimen>
            {i.casNumber && <Specimen>CAS {i.casNumber}</Specimen>}
            <Badge>{CATEGORY_LABEL[i.category]}</Badge>
            {i.low && <Badge tone="danger">Below reorder level</Badge>}
          </div>
          <h1 className="font-serif text-[38px] leading-[1.05] tracking-[-0.015em]">{i.name}</h1>
          <p className="mt-1.5 text-[13.5px] text-muted">
            {i.supplier} {i.catalogNo && <span className="font-mono">· {i.catalogNo}</span>}
          </p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setQr(true)}>
            <QrCode className="size-4" /> QR label
          </Button>
          {tech && (
            <Button variant="primary" onClick={() => setReceive(true)}>
              <Package className="size-4" /> Receive stock
            </Button>
          )}
        </div>
      </div>

      {!!i.hazards.length && (
        <div className="mb-5 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-lg border border-line bg-surface px-4 py-3">
          {i.hazards.map((h) => (
            <span key={h} className="flex items-center gap-2 text-[13px]">
              <Hazard code={h} size={30} />
              <span>
                <span className="block font-medium">{GHS_LABEL[h]}</span>
                <span className="font-mono text-[11px] text-muted">{h}</span>
              </span>
            </span>
          ))}
          {i.storageNote && <span className="ml-auto max-w-[420px] text-[12.5px] text-ink-2">{i.storageNote}</span>}
        </div>
      )}

      {i.warnings.map((w) => (
        <div key={w} className="mb-3 flex items-start gap-2.5 rounded-lg border border-danger/25 bg-danger-soft px-4 py-3 text-[13px] text-danger">
          <Warning className="mt-0.5 size-4 shrink-0" weight="fill" />
          <span>
            <b className="font-medium">Storage incompatibility.</b> {w}
          </span>
        </div>
      ))}

      <section className="mb-6 grid grid-cols-2 overflow-hidden rounded-lg border border-line bg-surface md:grid-cols-4 [&>*]:border-line max-md:[&>*:nth-child(-n+2)]:border-b md:[&>*:not(:last-child)]:border-r">
        <Readout label="On hand" value={i.quantity} unit={i.unit} tone={i.low ? 'danger' : undefined} />
        <Readout label="Reorder level" value={i.reorderLevel} unit={i.unit} />
        <Readout label="Active lots" value={active.length} />
        <Readout label="Stock value" value={Math.round(i.quantity * i.unitCost)} unit="ETB" note={`${num(i.unitCost, 2)} ETB / ${i.unit}`} />
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-6">
          <Panel title="Lots" padded={false}>
            {!i.lots.length ? (
              <p className="px-4 py-6 text-[13px] text-muted">No stock received yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-[13px]">
                  <thead>
                    <tr className="border-b border-line text-left text-[11.5px] uppercase tracking-[0.06em] text-faint">
                      <th className="px-4 py-2 font-medium">Lot</th>
                      <th className="w-[180px] px-4 py-2 font-medium">Remaining</th>
                      <th className="px-4 py-2 font-medium">Expires</th>
                      <th className="px-4 py-2 font-medium">Location</th>
                      <th className="px-4 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {i.lots.map((l) => {
                      const d = daysUntil(l.expiresAt);
                      return (
                        <tr key={l._id} className={cn('border-b border-line last:border-0', l.status !== 'active' && 'opacity-55')}>
                          <td className="px-4 py-2.5">
                            <span className="font-mono">{l.lotNumber}</span>
                            <div className="text-[11.5px] text-muted">received {fmtDate(l.receivedAt)}</div>
                          </td>
                          <td className="px-4 py-2.5">
                            <span className="font-mono">
                              {num(l.quantity, 2)} / {num(l.initialQuantity)} {i.unit}
                            </span>
                            <Meter value={l.quantity} max={l.initialQuantity} className="mt-1.5" tone={l.quantity / l.initialQuantity < 0.2 ? 'warn' : 'ink'} />
                          </td>
                          <td className="px-4 py-2.5">
                            {l.expiresAt ? (
                              <span className={cn('font-mono text-[12.5px]', d! < 0 ? 'text-danger' : d! <= 30 ? 'text-warn' : '')}>
                                {fmtDate(l.expiresAt)}
                                {d! < 0 && <span className="block font-sans text-[11.5px]">expired</span>}
                              </span>
                            ) : (
                              <span className="text-faint">—</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5 text-[12.5px] text-ink-2">{l.location?.name ?? '—'}</td>
                          <td className="px-4 py-2.5 text-right">
                            {l.status === 'active' ? (
                              <div className="flex justify-end gap-1">
                                {can('inventory:consume') && (
                                  <Button size="sm" onClick={() => setMove({ lot: l, type: 'consume' })}>
                                    <Drop className="size-3.5" /> Use
                                  </Button>
                                )}
                                {tech && (
                                  <>
                                    <Button size="sm" variant="ghost" onClick={() => setMove({ lot: l, type: 'adjust' })}>
                                      Adjust
                                    </Button>
                                    <Button size="sm" variant="ghost" className="text-danger" onClick={() => setMove({ lot: l, type: 'dispose' })}>
                                      Dispose
                                    </Button>
                                  </>
                                )}
                              </div>
                            ) : (
                              <StatusBadge status={l.status === 'disposed' ? 'disposed' : 'depleted'} />
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <Panel title="Ledger" padded={false}>
            <div className="scrollbar-thin max-h-[420px] overflow-y-auto">
              <table className="w-full text-[12.5px]">
                <tbody>
                  {i.movements.map((m) => (
                    <tr key={m._id} className="border-b border-line last:border-0">
                      <td className="whitespace-nowrap px-4 py-2 font-mono text-[11.5px] text-muted">{fmtWhen(m.createdAt)}</td>
                      <td className="px-2 py-2">
                        <Badge tone={m.type === 'receive' ? 'ok' : m.type === 'dispose' ? 'danger' : m.type === 'adjust' ? 'warn' : 'neutral'}>{m.type}</Badge>
                      </td>
                      <td className={cn('whitespace-nowrap px-2 py-2 text-right font-mono', m.quantity > 0 ? 'text-ok' : 'text-ink')}>
                        {m.quantity > 0 ? '+' : ''}
                        {num(m.quantity, 2)} {i.unit}
                      </td>
                      <td className="px-2 py-2 font-mono text-faint">→ {num(m.balanceAfter, 2)}</td>
                      <td className="px-2 py-2 text-muted">{m.lot?.lotNumber}</td>
                      <td className="px-4 py-2 text-ink-2">
                        {m.user?.name}
                        {m.project && <span className="text-muted"> · {m.project.code}</span>}
                        {m.note && <span className="block text-[11.5px] text-muted">{m.note}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>

        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-6">
          <Panel title="Weekly consumption">
            {i.consumption.length ? (
              <div className="h-36">
                <ResponsiveContainer>
                  <AreaChart data={i.consumption} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                    <defs>
                      <linearGradient id="c" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0" stopColor="var(--accent)" stopOpacity={0.25} />
                        <stop offset="1" stopColor="var(--accent)" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <XAxis dataKey="week" tickFormatter={(v) => format(new Date(v), 'd MMM')} tick={{ fontSize: 10.5, fill: 'var(--faint)' }} axisLine={false} tickLine={false} minTickGap={20} />
                    <YAxis tick={{ fontSize: 10.5, fill: 'var(--faint)' }} axisLine={false} tickLine={false} />
                    <RTooltip contentStyle={{ background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 6, fontSize: 12 }} labelFormatter={(v) => `Week of ${format(new Date(v), 'd MMM')}`} formatter={(v) => [`${num(Number(v), 2)} ${i.unit}`, 'Used']} />
                    <Area type="monotone" dataKey="used" stroke="var(--accent)" strokeWidth={1.75} fill="url(#c)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="text-[13px] text-muted">No consumption in the last 12 weeks.</p>
            )}
          </Panel>
          <Panel title="Details">
            <KeyValue
              items={[
                ['Storage class', STORAGE_LABEL[i.storageClass]],
                ['Unit', i.unit],
                ['Supplier', i.supplier || '—'],
                ['Catalogue', <span key="c" className="font-mono text-[12.5px]">{i.catalogNo || '—'}</span>],
              ]}
            />
          </Panel>
        </div>
      </div>

      <ReceiveDialog open={receive} onOpenChange={setReceive} item={i} />
      <MoveDialog state={move} onClose={() => setMove(null)} item={i} />
      <QrLabel open={qr} onOpenChange={setQr} code={i.sku} title={i.name} subtitle={`${lab?.code} · ${i.casNumber ? `CAS ${i.casNumber}` : CATEGORY_LABEL[i.category]}`} />
    </>
  );
}

function ReceiveDialog({ open, onOpenChange, item }: { open: boolean; onOpenChange: (v: boolean) => void; item: Detail }) {
  const qc = useQueryClient();
  const { data: locs } = useQuery({ queryKey: ['locations'], queryFn: () => api<{ items: Location[] }>('/locations'), enabled: open });
  const [f, setF] = useState({ lotNumber: '', quantity: '', expiresAt: '', location: '', note: '' });
  const save = useMutation({
    mutationFn: () => post(`/inventory/${item._id}/receive`, { ...f, quantity: Number(f.quantity), expiresAt: f.expiresAt || undefined, location: f.location || undefined }),
    onSuccess: () => {
      toast.success(`Received ${f.quantity} ${item.unit}`);
      qc.invalidateQueries({ queryKey: ['inventory-item', item._id] });
      qc.invalidateQueries({ queryKey: ['inventory'] });
      onOpenChange(false);
      setF({ lotNumber: '', quantity: '', expiresAt: '', location: '', note: '' });
    },
  });
  const storage = locs?.items.filter((l) => ['storage', 'shelf'].includes(l.type)) ?? [];
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={`Receive ${item.name}`}
      description="Creates a new lot and a ledger entry."
      footer={
        <Button variant="primary" loading={save.isPending} disabled={!f.lotNumber || !(Number(f.quantity) > 0)} onClick={() => save.mutate()}>
          Receive
        </Button>
      }
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Lot / batch number">
          <Input value={f.lotNumber} onChange={(e) => setF({ ...f, lotNumber: e.target.value })} className="font-mono" />
        </Field>
        <Field label={`Quantity (${item.unit})`}>
          <Input type="number" value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} />
        </Field>
        <Field label="Expiry date">
          <Input type="date" value={f.expiresAt} onChange={(e) => setF({ ...f, expiresAt: e.target.value })} />
        </Field>
        <Field label="Stored in">
          <Select value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })}>
            <option value="">—</option>
            {storage.map((l) => (
              <option key={l._id} value={l._id}>
                {l.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Note" className="col-span-2">
          <Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="PO number, delivery condition…" />
        </Field>
      </div>
    </Modal>
  );
}

function MoveDialog({ state, onClose, item }: { state: { lot: Lot; type: 'consume' | 'dispose' | 'adjust' } | null; onClose: () => void; item: Detail }) {
  const qc = useQueryClient();
  const { me } = useSession();
  const { data: projects } = useQuery({ queryKey: ['projects'], queryFn: () => api<{ items: Project[] }>('/projects'), enabled: !!state });
  const [qty, setQty] = useState('');
  const [project, setProject] = useState('');
  const [note, setNote] = useState('');
  const [err, setErr] = useState('');
  const save = useMutation({
    meta: { silent: true },
    mutationFn: () => post<{ balance: number }>('/inventory/movements', { lot: state!.lot._id, type: state!.type, quantity: state!.type === 'dispose' ? state!.lot.quantity || 1 : Number(qty), project: project || undefined, note: note || undefined }),
    onSuccess: (r) => {
      toast.success(state!.type === 'consume' ? `Logged ${qty} ${item.unit}` : state!.type === 'dispose' ? 'Lot disposed' : 'Stock adjusted', { description: `Lot ${state!.lot.lotNumber}: ${num(r.balance, 2)} ${item.unit} left` });
      qc.invalidateQueries({ queryKey: ['inventory-item', item._id] });
      qc.invalidateQueries({ queryKey: ['inventory'] });
      onClose();
      setQty('');
      setNote('');
      setProject('');
      setErr('');
    },
    onError: (e) => setErr(e instanceof ApiError ? (Object.values(e.fields)[0] ?? e.message) : 'Failed'),
  });
  const t = state?.type;
  return (
    <Modal
      open={!!state}
      onOpenChange={(v) => !v && onClose()}
      title={t === 'consume' ? `Use ${item.name}` : t === 'dispose' ? 'Dispose of lot' : 'Adjust after stock count'}
      description={state && `Lot ${state.lot.lotNumber} · ${num(state.lot.quantity, 2)} ${item.unit} remaining`}
      footer={
        <Button variant={t === 'dispose' ? 'danger' : 'primary'} loading={save.isPending} onClick={() => save.mutate()} disabled={t !== 'dispose' && !(Number(qty) >= 0 && qty !== '')}>
          {t === 'consume' ? 'Log usage' : t === 'dispose' ? 'Dispose' : 'Save count'}
        </Button>
      }
    >
      <div className="grid gap-3">
        {t !== 'dispose' && (
          <Field label={t === 'adjust' ? `Counted quantity (${item.unit})` : `Amount used (${item.unit})`}>
            <Input type="number" autoFocus value={qty} onChange={(e) => setQty(e.target.value)} />
          </Field>
        )}
        {t === 'consume' && (
          <Field label="Project" hint="Charges the reagent cost to the project">
            <Select value={project} onChange={(e) => setProject(e.target.value)}>
              <option value="">No project</option>
              {projects?.items
                .filter((p) => p.status !== 'completed' && p.members.some((m) => m._id === me?.user.id))
                .map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.code} · {p.name}
                  </option>
                ))}
            </Select>
          </Field>
        )}
        <Field label={t === 'consume' ? 'Note (optional)' : 'Reason'}>
          <Textarea rows={2} className="min-h-0" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t === 'dispose' ? 'Expired / contaminated…' : t === 'adjust' ? 'Monthly stock count' : ''} />
        </Field>
        {err && <p className="text-[13px] text-danger">{err}</p>}
      </div>
    </Modal>
  );
}
