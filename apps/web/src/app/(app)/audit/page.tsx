'use client';
import { useState } from 'react';
import { useInfiniteQuery, useMutation } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'motion/react';
import { CaretDown, LinkSimple, SealCheck, SealWarning } from '@phosphor-icons/react';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { cn, fmtWhen } from '@/lib/utils';
import { Empty, PageHeader, Panel, SkeletonRows } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/form';

type Entry = { _id: string; seq: number; action: string; entity: string; summary: string; actorName?: string; createdAt: string; hash: string; prevHash: string; diff?: unknown; ip?: string };
type Page = { items: Entry[]; nextBefore: number | null; entities: string[] };
type Verify = { ok: boolean; checked: number; brokenAt: number | null; reason?: string; head?: string; ms: number };

export default function AuditPage() {
  const { lab } = useSession();
  const [q, setQ] = useState('');
  const [entity, setEntity] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const qs = (before?: number | null) => new URLSearchParams({ ...(q ? { q } : {}), ...(entity ? { entity } : {}), ...(before ? { before: String(before) } : {}) }).toString();
  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ['audit', lab?.id, q, entity],
    queryFn: ({ pageParam }) => api<Page>(`/audit?${qs(pageParam)}`),
    initialPageParam: null as number | null,
    getNextPageParam: (p) => p.nextBefore,
  });
  const verify = useMutation({ meta: { silent: true }, mutationFn: () => api<Verify>('/audit/verify') });
  const items = data?.pages.flatMap((p) => p.items) ?? [];
  const v = verify.data;

  return (
    <>
      <PageHeader
        title="Audit trail"
        description="Every change, append-only. Each entry stores the SHA-256 of the one before it, so editing or deleting any row breaks the chain — and verification will say exactly where."
      />

      <Panel className="mb-6">
        <div className="flex flex-wrap items-center gap-4">
          <div className={cn('grid size-11 place-items-center rounded-full', !v ? 'bg-surface-2 text-muted' : v.ok ? 'bg-ok-soft text-ok' : 'bg-danger-soft text-danger')}>
            {v && !v.ok ? <SealWarning className="size-6" weight="fill" /> : <SealCheck className="size-6" weight={v?.ok ? 'fill' : 'regular'} />}
          </div>
          <div className="min-w-0 flex-1">
            <AnimatePresence mode="wait">
              <motion.div key={v ? String(v.ok) : 'idle'} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                {!v ? (
                  <>
                    <div className="text-[14px] font-medium">Chain integrity</div>
                    <div className="text-[12.5px] text-muted">Recompute every hash from the first entry to the last.</div>
                  </>
                ) : v.ok ? (
                  <>
                    <div className="text-[14px] font-medium text-ok">Intact — {v.checked.toLocaleString()} entries verified in {v.ms} ms</div>
                    <div className="truncate font-mono text-[11.5px] text-muted">head {v.head}</div>
                  </>
                ) : (
                  <>
                    <div className="text-[14px] font-medium text-danger">Chain broken at entry #{v.brokenAt}</div>
                    <div className="text-[12.5px] text-danger">{v.reason}</div>
                  </>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
          <Button variant={v ? 'secondary' : 'primary'} loading={verify.isPending} onClick={() => verify.mutate()}>
            {v ? 'Verify again' : 'Verify chain'}
          </Button>
        </div>
      </Panel>

      <div className="mb-4 flex flex-wrap gap-3">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search summaries…" className="max-w-[300px]" />
        <Select value={entity} onChange={(e) => setEntity(e.target.value)} className="w-[180px]">
          <option value="">All records</option>
          {data?.pages[0]?.entities.map((e) => (
            <option key={e}>{e}</option>
          ))}
        </Select>
      </div>

      {isLoading ? (
        <Panel padded={false}>
          <SkeletonRows rows={10} />
        </Panel>
      ) : !items.length ? (
        <Empty art="search" title="No entries" />
      ) : (
        <div className="overflow-hidden rounded-lg border border-line bg-surface">
          {items.map((e) => (
            <div key={e._id} className={cn('border-b border-line last:border-0', v && !v.ok && v.brokenAt === e.seq && 'bg-danger-soft')}>
              <button onClick={() => setOpen(open === e._id ? null : e._id)} className="flex w-full items-center gap-4 px-4 py-2.5 text-left hover:bg-surface-2/60">
                <span className="w-12 shrink-0 text-right font-mono text-[11.5px] text-faint">#{e.seq}</span>
                <span className="w-[120px] shrink-0 font-mono text-[11.5px] text-muted">{fmtWhen(e.createdAt)}</span>
                <span className="hidden w-[150px] shrink-0 truncate font-mono text-[11.5px] text-ink-2 md:block">{e.action}</span>
                <span className="min-w-0 flex-1 truncate text-[13px]">{e.summary}</span>
                <span className="hidden shrink-0 text-[12.5px] text-muted sm:block">{e.actorName ?? 'system'}</span>
                <CaretDown className={cn('size-3.5 shrink-0 text-faint transition-transform', open === e._id && 'rotate-180')} />
              </button>
              <AnimatePresence>
                {open === e._id && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                    <div className="grid gap-2 border-t border-dashed border-line bg-surface-2/40 px-4 py-3 pl-20 font-mono text-[11.5px]">
                      <div className="flex items-center gap-2 text-muted">
                        <LinkSimple className="size-3.5" /> prev <span className="truncate text-ink-2">{e.prevHash}</span>
                      </div>
                      <div className="flex items-center gap-2 text-muted">
                        <span className="w-[54px]">hash</span> <span className="truncate text-ink">{e.hash}</span>
                      </div>
                      {e.diff != null && <pre className="scrollbar-thin mt-1 max-h-48 overflow-auto rounded border border-line bg-surface p-2 text-[11px] text-ink-2">{JSON.stringify(e.diff, null, 2)}</pre>}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ))}
        </div>
      )}
      {hasNextPage && (
        <div className="mt-4 flex justify-center">
          <Button loading={isFetchingNextPage} onClick={() => fetchNextPage()}>
            Load older entries
          </Button>
        </div>
      )}
    </>
  );
}
