'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { Certificate, LockSimple, MagnifyingGlass, Plus, ShieldCheck, Wrench, SquaresFour, Rows } from '@phosphor-icons/react';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { Equipment } from '@/lib/types';
import { cn, daysUntil, fmtMins, num } from '@/lib/utils';
import { Empty, PageHeader, Skeleton } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { Input, Segmented } from '@/components/ui/form';
import { Specimen, StatusBadge } from '@/components/ui/badge';
import { Tip } from '@/components/ui/overlay';
import { EquipmentForm } from '@/components/equipment/equipment-form';

export default function EquipmentPage() {
  const { lab, can } = useSession();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [view, setView] = useState<'grid' | 'table'>('grid');
  const [form, setForm] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ['equipment', lab?.id, 'all'], queryFn: () => api<{ items: Equipment[]; categories: string[] }>('/equipment') });

  const items = useMemo(() => {
    const s = q.toLowerCase();
    return (data?.items ?? []).filter(
      (e) => (status === 'all' || e.status === status) && (!s || [e.name, e.model, e.manufacturer, e.assetTag, e.category].some((v) => v?.toLowerCase().includes(s))),
    );
  }, [data, q, status]);

  const grouped = useMemo(() => {
    const m = new Map<string, Equipment[]>();
    for (const e of items) m.set(e.category, [...(m.get(e.category) ?? []), e]);
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [items]);

  return (
    <>
      <PageHeader
        title="Instruments"
        description={`${data?.items.length ?? '–'} instruments in ${lab?.name}. Locked ones need training before you can book them.`}
        actions={
          can('equipment:write') && (
            <Button variant="primary" onClick={() => setForm(true)}>
              <Plus className="size-4" /> Add instrument
            </Button>
          )
        }
      />
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-[320px]">
          <MagnifyingGlass className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by name, model, asset tag…" className="pl-8" />
        </div>
        <Segmented
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: 'All' },
            { value: 'available', label: 'Available' },
            { value: 'in_use', label: 'In use' },
            { value: 'maintenance', label: 'Maintenance' },
          ]}
        />
        <Segmented
          className="ml-auto"
          value={view}
          onChange={setView}
          options={[
            { value: 'grid', label: <SquaresFour className="size-4" /> },
            { value: 'table', label: <Rows className="size-4" /> },
          ]}
        />
      </div>

      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-40" />
          ))}
        </div>
      ) : !items.length ? (
        <Empty art="search" title="No instruments match" />
      ) : view === 'grid' ? (
        <div className="grid gap-8">
          {grouped.map(([cat, list]) => (
            <section key={cat}>
              <h2 className="mb-3 flex items-baseline gap-2 text-[12px] font-medium uppercase tracking-[0.08em] text-faint">
                {cat} <span className="font-mono normal-case tracking-normal">{list.length}</span>
              </h2>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {list.map((e, i) => (
                  <motion.div key={e._id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 8) * 0.025 }}>
                    <EquipmentCard e={e} />
                  </motion.div>
                ))}
              </div>
            </section>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full min-w-[860px] text-[13px]">
            <thead>
              <tr className="border-b border-line text-left text-[11.5px] font-medium uppercase tracking-[0.06em] text-faint">
                <th className="px-4 py-2.5 font-medium">Instrument</th>
                <th className="px-4 py-2.5 font-medium">Asset tag</th>
                <th className="px-4 py-2.5 font-medium">Room</th>
                <th className="px-4 py-2.5 font-medium">Rules</th>
                <th className="px-4 py-2.5 text-right font-medium">Logged use</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {items.map((e) => (
                <tr key={e._id} className="border-b border-line last:border-0 hover:bg-surface-2/60">
                  <td className="px-4 py-2.5">
                    <Link href={`/equipment/${e._id}`} className="font-medium hover:underline">
                      {e.name}
                    </Link>
                    <div className="text-[12px] text-muted">{e.manufacturer}</div>
                  </td>
                  <td className="px-4 py-2.5">
                    <Specimen>{e.assetTag}</Specimen>
                  </td>
                  <td className="px-4 py-2.5 text-ink-2">{e.location?.name ?? '—'}</td>
                  <td className="px-4 py-2.5">
                    <RuleIcons e={e} />
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono">{num(e.usageMinutes / 60)} h</td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={e.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <EquipmentForm open={form} onOpenChange={setForm} />
    </>
  );
}

function RuleIcons({ e }: { e: Equipment }) {
  const { can } = useSession();
  const locked = e.bookingRules.requiresCertification && !e.myCertificationExpiresAt && !can('booking:bypass-rules');
  const calDays = e.calibration?.intervalDays ? daysUntil(e.calibration.nextDueAt) : null;
  return (
    <span className="flex items-center gap-2 text-muted">
      {e.bookingRules.requiresCertification && (
        <Tip content={locked ? `Training required — ${e.training.sopTitle}` : 'You are certified'}>
          {locked ? <LockSimple className="size-4 text-danger" /> : <Certificate className="size-4 text-ok" />}
        </Tip>
      )}
      {e.bookingRules.requiresApproval && (
        <Tip content="Manager approval required">
          <ShieldCheck className="size-4" />
        </Tip>
      )}
      {calDays !== null && calDays < 15 && (
        <Tip content={calDays < 0 ? `Calibration overdue by ${-calDays} days` : `Calibration due in ${calDays} days`}>
          <Wrench className={cn('size-4', calDays < 0 ? 'text-danger' : 'text-warn')} />
        </Tip>
      )}
    </span>
  );
}

function EquipmentCard({ e }: { e: Equipment }) {
  return (
    <Link href={`/equipment/${e._id}`} className="group flex h-full flex-col rounded-lg border border-line bg-surface p-4 transition-[border-color,transform] duration-200 hover:-translate-y-0.5 hover:border-line-2">
      <div className="flex items-start justify-between gap-3">
        <Specimen>{e.assetTag}</Specimen>
        <StatusBadge status={e.status} />
      </div>
      <h3 className="mt-4 text-[15px] font-semibold leading-snug group-hover:underline">{e.name}</h3>
      <p className="mt-0.5 truncate text-[12.5px] text-muted">
        {e.manufacturer}
        {e.model && ` · ${e.model}`}
      </p>
      <div className="flex-1" />
      <div className="mt-4 flex items-center justify-between gap-3 border-t border-dashed border-line pt-3 text-[12px] text-muted">
        <span className="truncate">{e.location?.name ?? 'No room'}</span>
        <span className="flex items-center gap-3">
          <RuleIcons e={e} />
          <span className="font-mono">≤ {fmtMins(e.bookingRules.maxMinutes)}</span>
        </span>
      </div>
    </Link>
  );
}
