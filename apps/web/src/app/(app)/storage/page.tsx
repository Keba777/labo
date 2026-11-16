'use client';
import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CaretRight, Cube, Door, Package, Plus, Snowflake, Stack } from '@phosphor-icons/react';
import { api, post } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { Location } from '@/lib/types';
import { cellLabel, cn } from '@/lib/utils';
import { Empty, KeyValue, Meter, PageHeader, Panel, Skeleton } from '@/components/ui/misc';
import { Specimen, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/form';
import { Modal } from '@/components/ui/overlay';
import { BoxGrid, CapLegend, type GridSample } from '@/components/samples/box-grid';

type GridResp = { box: Location; samples: (GridSample & { owner?: { name: string }; project?: { code: string; name: string } })[] };

const ICON = { room: Door, storage: Snowflake, shelf: Stack, rack: Stack, box: Cube };

function StoragePage() {
  const params = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const { lab, can } = useSession();
  const { data: locs, isLoading } = useQuery({ queryKey: ['locations', lab?.id], queryFn: () => api<{ items: (Location & { used?: number })[] }>('/locations') });
  const boxes = useMemo(() => locs?.items.filter((l) => l.type === 'box') ?? [], [locs]);
  const [boxId, setBoxId] = useState<string | null>(params.get('box'));
  const [selected, setSelected] = useState<string | null>(null);
  const [newLoc, setNewLoc] = useState(false);
  const editable = can('sample:write');

  useEffect(() => {
    if (!boxId && boxes.length) setBoxId(boxes[0]._id);
  }, [boxes, boxId]);

  const { data: grid } = useQuery({ queryKey: ['box', boxId], queryFn: () => api<GridResp>(`/locations/${boxId}/grid`), enabled: !!boxId });

  const move = useMutation({
    mutationFn: ({ s, row, col }: { s: GridSample; row: number; col: number }) => post(`/samples/${s._id}/move`, { box: boxId, row, col }),
    onMutate: async ({ s, row, col }) => {
      await qc.cancelQueries({ queryKey: ['box', boxId] });
      const prev = qc.getQueryData<GridResp>(['box', boxId]);
      if (prev) qc.setQueryData<GridResp>(['box', boxId], { ...prev, samples: prev.samples.map((x) => (x._id === s._id ? { ...x, row, col } : x)) });
      return { prev };
    },
    onError: (_e, _v, ctx) => ctx?.prev && qc.setQueryData(['box', boxId], ctx.prev),
    onSuccess: (_r, { s, row, col }) => toast.success(`${s.code} moved to ${cellLabel(row, col)}`, { description: 'Logged in the chain of custody.' }),
    onSettled: () => qc.invalidateQueries({ queryKey: ['box', boxId] }),
  });

  // Build tree: rooms → children
  const children = useMemo(() => {
    const m = new Map<string | null, Location[]>();
    for (const l of locs?.items ?? []) m.set(l.parent ?? null, [...(m.get(l.parent ?? null) ?? []), l]);
    return m;
  }, [locs]);

  const types = useMemo(() => Array.from(new Set(grid?.samples.map((s) => s.type) ?? [])).sort(), [grid]);
  const sel = grid?.samples.find((s) => s._id === selected);
  const box = grid?.box;
  const capacity = (box?.grid?.rows ?? 9) * (box?.grid?.cols ?? 9);

  return (
    <>
      <PageHeader
        title="Storage"
        description="Rooms, freezers, racks and boxes. Drag a tube to another cell to move it — every move is recorded."
        actions={
          can('lab:manage') && (
            <Button onClick={() => setNewLoc(true)}>
              <Plus className="size-4" /> Add location
            </Button>
          )
        }
      />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        <Panel title="Locations" padded={false} className="self-start">
          {isLoading ? (
            <div className="space-y-2 p-4">
              <Skeleton className="h-6" />
              <Skeleton className="h-6" />
              <Skeleton className="h-6" />
            </div>
          ) : (
            <div className="scrollbar-thin max-h-[640px] overflow-y-auto py-2">
              {(children.get(null) ?? []).map((room) => (
                <TreeNode key={room._id} node={room} depth={0} childrenMap={children} activeBox={boxId} onPick={(id) => { setBoxId(id); setSelected(null); router.replace(`/storage?box=${id}`); }} />
              ))}
            </div>
          )}
        </Panel>

        <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-6">
          {!box ? (
            <Empty art="box" title="Pick a box">
              Choose a box on the left to see its contents.
            </Empty>
          ) : (
            <>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div className="min-w-0">
                  <div className="truncate text-[12.5px] text-muted">{box.path.split(' / ').slice(0, -1).join(' / ')}</div>
                  <h2 className="font-serif text-[28px] leading-tight">{box.name}</h2>
                </div>
                <div className="w-48">
                  <div className="mb-1 flex justify-between text-[12px] text-muted">
                    <span>Occupancy</span>
                    <span className="font-mono text-ink">
                      {grid?.samples.length}/{capacity}
                    </span>
                  </div>
                  <Meter value={grid?.samples.length ?? 0} max={capacity} tone={(grid?.samples.length ?? 0) / capacity > 0.9 ? 'warn' : 'ink'} />
                </div>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[auto_1fr]">
                <div className="overflow-x-auto">
                  <BoxGrid
                    rows={box.grid?.rows ?? 9}
                    cols={box.grid?.cols ?? 9}
                    samples={grid?.samples ?? []}
                    types={types}
                    editable={editable}
                    selected={selected}
                    onSelect={(s) => setSelected(s?._id ?? null)}
                    onMove={(s, row, col) => move.mutate({ s, row, col })}
                  />
                  <div className="mt-3">
                    <CapLegend types={types} />
                  </div>
                </div>
                <Panel title={sel ? <Specimen>{sel.code}</Specimen> : 'Tube'} className="self-start">
                  {sel ? (
                    <>
                      <h3 className="text-[15px] font-semibold">{sel.name || sel.type}</h3>
                      <div className="mt-1">
                        <StatusBadge status={sel.status} />
                      </div>
                      <KeyValue
                        className="mt-4"
                        items={[
                          ['Position', <span key="p" className="font-mono">{cellLabel(sel.row, sel.col)}</span>],
                          ['Type', sel.type],
                          ['Volume', sel.volume ? `${sel.volume} ${sel.unit}` : '—'],
                          ['Project', sel.project ? `${sel.project.code}` : '—'],
                          ['Owner', sel.owner?.name ?? '—'],
                        ]}
                      />
                      <Link href={`/samples/${sel._id}`} className="mt-4 inline-block">
                        <Button size="sm">Open sample</Button>
                      </Link>
                    </>
                  ) : (
                    <p className="text-[13px] text-muted">Click a tube to inspect it.{editable && ' Drag it to an empty cell to move it.'}</p>
                  )}
                </Panel>
              </div>
            </>
          )}
        </div>
      </div>
      <NewLocation open={newLoc} onOpenChange={setNewLoc} locations={locs?.items ?? []} />
    </>
  );
}

function TreeNode({ node, depth, childrenMap, activeBox, onPick }: { node: Location & { used?: number }; depth: number; childrenMap: Map<string | null, Location[]>; activeBox: string | null; onPick: (id: string) => void }) {
  const kids = childrenMap.get(node._id) ?? [];
  const [open, setOpen] = useState(true);
  const Icon = ICON[node.type] ?? Package;
  const isBox = node.type === 'box';
  const cap = (node.grid?.rows ?? 9) * (node.grid?.cols ?? 9);
  return (
    <div>
      <button
        onClick={() => (isBox ? onPick(node._id) : setOpen((o) => !o))}
        className={cn('flex w-full items-center gap-2 py-1.5 pr-3 text-left text-[13px] hover:bg-surface-2', activeBox === node._id && 'bg-surface-2 font-medium')}
        style={{ paddingLeft: 12 + depth * 14 }}
      >
        {!isBox ? <CaretRight className={cn('size-3 shrink-0 text-faint transition-transform', open && kids.length && 'rotate-90', !kids.length && 'opacity-0')} /> : <span className="w-3" />}
        <Icon className={cn('size-4 shrink-0', isBox ? 'text-accent' : 'text-muted')} />
        <span className="min-w-0 flex-1 truncate">{node.name}</span>
        {isBox && <span className="font-mono text-[11px] text-faint">{node.used ?? 0}/{cap}</span>}
        {node.conditions?.tempC !== undefined && node.conditions?.tempC !== null && <span className="font-mono text-[11px] text-info">{node.conditions.tempC} °C</span>}
      </button>
      {open && kids.map((k) => <TreeNode key={k._id} node={k} depth={depth + 1} childrenMap={childrenMap} activeBox={activeBox} onPick={onPick} />)}
    </div>
  );
}

function NewLocation({ open, onOpenChange, locations }: { open: boolean; onOpenChange: (v: boolean) => void; locations: Location[] }) {
  const qc = useQueryClient();
  const [f, setF] = useState({ type: 'box', name: '', parent: '', rows: 9, cols: 9, tempC: '' });
  const save = useMutation({
    mutationFn: () =>
      post('/locations', {
        type: f.type,
        name: f.name,
        parent: f.parent || null,
        grid: f.type === 'box' ? { rows: f.rows, cols: f.cols } : undefined,
        conditions: f.tempC !== '' ? { tempC: Number(f.tempC) } : undefined,
      }),
    onSuccess: () => {
      toast.success(`${f.name} created`);
      qc.invalidateQueries({ queryKey: ['locations'] });
      onOpenChange(false);
    },
  });
  const parents = locations.filter((l) => l.type !== 'box');
  return (
    <Modal open={open} onOpenChange={onOpenChange} title="Add location" footer={<Button variant="primary" loading={save.isPending} onClick={() => save.mutate()} disabled={!f.name || (f.type !== 'room' && !f.parent)}>Create</Button>}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Type">
          <Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
            <option value="room">Room</option>
            <option value="storage">Freezer / fridge / cabinet</option>
            <option value="shelf">Shelf</option>
            <option value="rack">Rack</option>
            <option value="box">Box</option>
          </Select>
        </Field>
        <Field label="Name">
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Box 05 · Plasmids" />
        </Field>
        {f.type !== 'room' && (
          <Field label="Inside" className="col-span-2">
            <Select value={f.parent} onChange={(e) => setF({ ...f, parent: e.target.value })}>
              <option value="">Choose…</option>
              {parents.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.path}
                </option>
              ))}
            </Select>
          </Field>
        )}
        {f.type === 'box' && (
          <>
            <Field label="Rows">
              <Input type="number" min={1} max={12} value={f.rows} onChange={(e) => setF({ ...f, rows: +e.target.value })} />
            </Field>
            <Field label="Columns">
              <Input type="number" min={1} max={12} value={f.cols} onChange={(e) => setF({ ...f, cols: +e.target.value })} />
            </Field>
          </>
        )}
        {f.type === 'storage' && (
          <Field label="Temperature (°C)">
            <Input type="number" value={f.tempC} onChange={(e) => setF({ ...f, tempC: e.target.value })} />
          </Field>
        )}
      </div>
    </Modal>
  );
}

export default function Page() {
  return (
    <Suspense>
      <StoragePage />
    </Suspense>
  );
}
