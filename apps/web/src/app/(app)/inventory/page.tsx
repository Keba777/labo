'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { DownloadSimple, MagnifyingGlass, Plus } from '@phosphor-icons/react';
import { ApiError, api, download, post } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { InventoryItem } from '@/lib/types';
import { cn, daysUntil, fmtDate, num } from '@/lib/utils';
import { Empty, Meter, PageHeader, Panel, SkeletonRows } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { Field, Input, Segmented, Select, Textarea } from '@/components/ui/form';
import { Badge } from '@/components/ui/badge';
import { CATEGORY_LABEL, STORAGE_LABEL } from '@/lib/labels';
import { Hazards, GHS_LABEL } from '@/components/ui/hazard';
import { Drawer } from '@/components/ui/overlay';


export default function InventoryPage() {
  const { lab, can } = useSession();
  const router = useRouter();
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [adding, setAdding] = useState(false);
  const { data, isLoading } = useQuery({
    queryKey: ['inventory', lab?.id, filter],
    queryFn: () => api<{ items: InventoryItem[] }>(`/inventory${filter !== 'all' ? `?filter=${filter}` : ''}`),
  });

  const items = useMemo(() => {
    const s = q.toLowerCase();
    return (data?.items ?? []).filter((i) => (!category || i.category === category) && (!s || [i.name, i.casNumber, i.sku, i.supplier, i.catalogNo].some((v) => v?.toLowerCase().includes(s))));
  }, [data, q, category]);

  const value = items.reduce((s, i) => s + i.quantity * i.unitCost, 0);

  return (
    <>
      <PageHeader
        title="Inventory"
        description="Chemicals, reagents and consumables. Stock is derived from an append-only ledger — every gram is accounted for."
        actions={
          <>
            {can('report:read') && (
              <Button onClick={() => download('/reports/export/inventory.csv', `labo-inventory.csv`)}>
                <DownloadSimple className="size-4" /> Export
              </Button>
            )}
            {can('inventory:write') && (
              <Button variant="primary" onClick={() => setAdding(true)}>
                <Plus className="size-4" /> Add item
              </Button>
            )}
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-[320px]">
          <MagnifyingGlass className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, CAS number, catalogue…" className="pl-8" />
        </div>
        <Segmented
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All' },
            { value: 'low', label: 'Low stock' },
            { value: 'expiring', label: 'Expiring ≤ 90 d' },
            { value: 'hazardous', label: 'Hazardous' },
          ]}
        />
        <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-[150px]">
          <option value="">All categories</option>
          {Object.entries(CATEGORY_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
        <span className="ml-auto text-[12.5px] text-muted">
          {items.length} items · <span className="font-mono text-ink">{num(value)}</span> ETB on hand
        </span>
      </div>

      {isLoading ? (
        <Panel padded={false}>
          <SkeletonRows rows={10} />
        </Panel>
      ) : !items.length ? (
        <Empty art="flask" title="Nothing here">
          {filter === 'low' ? 'Every item is above its reorder level.' : filter === 'expiring' ? 'No lots expire in the next 90 days.' : 'Try a different search.'}
        </Empty>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full min-w-[960px] text-[13px]">
            <thead>
              <tr className="border-b border-line text-left text-[11.5px] uppercase tracking-[0.06em] text-faint">
                <th className="px-4 py-2.5 font-medium">Item</th>
                <th className="px-4 py-2.5 font-medium">Hazards</th>
                <th className="px-4 py-2.5 font-medium">Storage</th>
                <th className="w-[200px] px-4 py-2.5 font-medium">On hand</th>
                <th className="px-4 py-2.5 font-medium">Lots</th>
                <th className="px-4 py-2.5 font-medium">Next expiry</th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => {
                const days = daysUntil(i.nextExpiry);
                const pct = i.reorderLevel ? (i.quantity / (i.reorderLevel * 3)) * 100 : 100;
                return (
                  <tr key={i._id} onClick={() => router.push(`/inventory/${i._id}`)} className="cursor-pointer border-b border-line last:border-0 hover:bg-surface-2/60">
                    <td className="px-4 py-2.5">
                      <Link href={`/inventory/${i._id}`} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
                        {i.name}
                      </Link>
                      <div className="mt-0.5 flex items-center gap-2 font-mono text-[11.5px] text-muted">
                        {i.sku}
                        {i.casNumber && <span>CAS {i.casNumber}</span>}
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <Hazards codes={i.hazards} />
                    </td>
                    <td className="px-4 py-2.5 text-ink-2">
                      {STORAGE_LABEL[i.storageClass]}
                      <div className="text-[11.5px] text-faint">{CATEGORY_LABEL[i.category]}</div>
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className={cn('font-mono', i.low && 'text-danger')}>
                          {num(i.quantity, 2)} <span className="font-sans text-[11.5px] text-muted">{i.unit}</span>
                        </span>
                        {i.low && <Badge tone="danger">Reorder</Badge>}
                      </div>
                      <Meter value={pct} className="mt-1.5" tone={i.low ? 'danger' : 'ink'} />
                    </td>
                    <td className="px-4 py-2.5 font-mono text-ink-2">{i.lots}</td>
                    <td className="px-4 py-2.5">
                      {i.nextExpiry ? (
                        <span className={cn('font-mono text-[12.5px]', days! < 0 ? 'text-danger' : days! <= 30 ? 'text-warn' : 'text-ink-2')}>
                          {fmtDate(i.nextExpiry)}
                          <span className="block font-sans text-[11.5px]">{days! < 0 ? `expired ${-days!} d ago` : `in ${days} d`}</span>
                        </span>
                      ) : (
                        <span className="text-faint">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <NewItem open={adding} onOpenChange={setAdding} />
    </>
  );
}

function NewItem({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const router = useRouter();
  const blank = { name: '', category: 'chemical', casNumber: '', catalogNo: '', supplier: '', unit: 'mL', unitCost: 0, hazards: [] as string[], storageClass: 'general', storageNote: '', reorderLevel: 0 };
  const [f, setF] = useState(blank);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    meta: { silent: true },
    mutationFn: () => post<InventoryItem>('/inventory', f),
    onSuccess: (i) => {
      toast.success(`${i.name} added as ${i.sku}`);
      qc.invalidateQueries({ queryKey: ['inventory'] });
      onOpenChange(false);
      setF(blank);
      router.push(`/inventory/${i._id}`);
    },
    onError: (e) => e instanceof ApiError && setErrors({ ...e.fields, _: e.message }),
  });
  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      title="Add inventory item"
      subtitle="Receive stock against it afterwards — quantities always come from the ledger."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" loading={save.isPending} onClick={() => save.mutate()} disabled={f.name.length < 2}>
            Add item
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Field label="Name" error={errors.name}>
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Ethanol, absolute" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Category">
            <Select value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
              {Object.entries(CATEGORY_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="CAS number" error={errors.casNumber} hint="e.g. 64-17-5">
            <Input value={f.casNumber} onChange={(e) => setF({ ...f, casNumber: e.target.value })} className="font-mono" />
          </Field>
          <Field label="Supplier">
            <Input value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })} />
          </Field>
          <Field label="Catalogue no.">
            <Input value={f.catalogNo} onChange={(e) => setF({ ...f, catalogNo: e.target.value })} className="font-mono" />
          </Field>
          <Field label="Unit">
            <Input value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} placeholder="mL, g, L, boxes…" />
          </Field>
          <Field label="Unit cost (ETB)">
            <Input type="number" value={f.unitCost} onChange={(e) => setF({ ...f, unitCost: +e.target.value })} />
          </Field>
          <Field label="Reorder level" hint="Alert when stock falls to this">
            <Input type="number" value={f.reorderLevel} onChange={(e) => setF({ ...f, reorderLevel: +e.target.value })} />
          </Field>
          <Field label="Storage class" hint="Used for segregation warnings">
            <Select value={f.storageClass} onChange={(e) => setF({ ...f, storageClass: e.target.value })}>
              {Object.entries(STORAGE_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field label="GHS hazards">
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(GHS_LABEL).map(([code, label]) => {
              const on = f.hazards.includes(code);
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => setF({ ...f, hazards: on ? f.hazards.filter((h) => h !== code) : [...f.hazards, code] })}
                  className={cn('flex items-center gap-1.5 rounded-md border px-2 py-1 text-[12px]', on ? 'border-ink bg-ink text-paper' : 'border-line-2 text-ink-2 hover:bg-surface-2')}
                >
                  <Hazards codes={[code]} size={16} />
                  {label}
                </button>
              );
            })}
          </div>
        </Field>
        <Field label="Storage note">
          <Textarea rows={2} value={f.storageNote} onChange={(e) => setF({ ...f, storageNote: e.target.value })} placeholder="e.g. Keep away from oxidizers" />
        </Field>
        {errors._ && <p className="text-[13px] text-danger">{errors._}</p>}
      </div>
    </Drawer>
  );
}
