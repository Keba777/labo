'use client';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { ArrowsOut, Wrench } from '@phosphor-icons/react';
import { api } from '@/lib/api';
import { useSession } from '@/lib/session';
import { cn, fmtTime } from '@/lib/utils';
import { PageHeader, Skeleton } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { Dot } from '@/components/ui/badge';

type Item = { id: string; name: string; assetTag: string; category: string; status: string; current: { user: string; since: string; until: string } | null; next: { user: string; start: string; end: string } | null };
type Board = { rooms: { id: string; name: string; safetyLevel: string; ppe: string[]; equipment: Item[] }[]; stats: { inUse: number; peopleIn: number; total: number }; at: string };

/** A wall-display view of the lab: who's on what, right now. Updates over the socket. */
export default function BoardPage() {
  const { lab } = useSession();
  const { data, isLoading } = useQuery({ queryKey: ['board', lab?.id], queryFn: () => api<Board>('/labs/board'), refetchInterval: 60_000 });
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 15_000);
    return () => clearInterval(t);
  }, []);

  return (
    <>
      <PageHeader
        eyebrow={
          <span className="flex items-center gap-2">
            <Dot tone="ok" pulse /> Live
          </span>
        }
        title={lab?.name ?? 'Live board'}
        description={
          data ? (
            <>
              <b className="font-medium text-ink">{data.stats.inUse}</b> of {data.stats.total} instruments running · <b className="font-medium text-ink">{data.stats.peopleIn}</b> people at the bench
            </>
          ) : undefined
        }
        actions={
          <div className="flex items-center gap-4">
            <span className="font-mono text-[28px] leading-none tracking-tight tabular-nums">{fmtTime(now)}</span>
            <Button size="icon" onClick={() => document.documentElement.requestFullscreen?.()} aria-label="Full screen">
              <ArrowsOut className="size-4" />
            </Button>
          </div>
        }
      />
      {isLoading || !data ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-64" />
          <Skeleton className="h-64" />
        </div>
      ) : (
        <div className="grid gap-8">
          {data.rooms.map((r) => (
            <section key={r.id ?? 'none'}>
              <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 className="font-serif text-[24px] leading-none">{r.name}</h2>
                {r.safetyLevel && <span className="rounded-sm border border-line-2 px-1.5 py-px font-mono text-[11px] text-ink-2">{r.safetyLevel}</span>}
                {!!r.ppe?.length && <span className="text-[12px] text-muted">PPE: {r.ppe.join(' · ')}</span>}
              </div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {r.equipment.map((e, i) => (
                  <BoardTile key={e.id} e={e} now={now} i={i} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}

function BoardTile({ e, now, i }: { e: Item; now: Date; i: number }) {
  const down = ['maintenance', 'out_of_service'].includes(e.status);
  const running = !!e.current;
  const progress = running ? Math.min(100, Math.max(0, ((now.getTime() - new Date(e.current!.since).getTime()) / (new Date(e.current!.until).getTime() - new Date(e.current!.since).getTime())) * 100)) : 0;
  const leftMin = running ? Math.round((new Date(e.current!.until).getTime() - now.getTime()) / 60000) : 0;
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
      <Link
        href={`/equipment/${e.id}`}
        className={cn(
          'relative flex h-[148px] flex-col overflow-hidden rounded-lg border p-4 transition-colors',
          running ? 'border-ink bg-ink text-paper' : down ? 'border-line bg-[repeating-linear-gradient(135deg,var(--surface)_0_8px,var(--surface-2)_8px_16px)]' : 'border-line bg-surface hover:border-line-2',
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <span className={cn('font-mono text-[11px]', running ? 'text-paper/60' : 'text-faint')}>{e.assetTag}</span>
          {running ? (
            <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-accent">
              <span className="size-1.5 animate-[pulse-dot_1.6s_ease-in-out_infinite] rounded-full bg-accent" /> Running
            </span>
          ) : down ? (
            <span className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wider text-warn">
              <Wrench className="size-3.5" /> Down
            </span>
          ) : (
            <span className="text-[11px] font-medium uppercase tracking-wider text-ok">Free</span>
          )}
        </div>
        <h3 className="mt-2 line-clamp-2 text-[15px] font-semibold leading-snug">{e.name}</h3>
        <div className="flex-1" />
        {running ? (
          <>
            <div className="flex items-baseline justify-between text-[12.5px]">
              <span className="font-medium">{e.current!.user}</span>
              <span className="font-mono text-paper/70">{leftMin > 0 ? `${leftMin} min left` : 'overrunning'}</span>
            </div>
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-paper/15">
              <div className="h-full rounded-full bg-accent transition-[width] duration-1000" style={{ width: `${progress}%` }} />
            </div>
          </>
        ) : (
          <div className="text-[12.5px] text-muted">
            {e.next ? (
              <>
                Next <span className="font-mono text-ink">{fmtTime(e.next.start)}</span> · {e.next.user}
              </>
            ) : down ? (
              'Under maintenance'
            ) : (
              'Nothing booked in the next 24 h'
            )}
          </div>
        )}
      </Link>
    </motion.div>
  );
}
