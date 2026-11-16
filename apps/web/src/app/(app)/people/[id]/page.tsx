'use client';
import { use } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft } from '@phosphor-icons/react';
import { api } from '@/lib/api';
import { cn, daysUntil, fmtDate, fmtWhen } from '@/lib/utils';
import { Avatar, Empty, Panel, Readout, Skeleton } from '@/components/ui/misc';
import { Badge, Specimen, StatusBadge } from '@/components/ui/badge';

type Detail = {
  user: { id: string; name: string; email: string; title: string; status: string; role: string; roleLabel: string; reliability: number };
  bookings: { _id: string; start: string; end: string; status: string; equipment: { _id: string; name: string; assetTag: string } }[];
  certifications: { _id: string; expiresAt: string; certifiedAt: string; equipment: { _id: string; name: string; assetTag: string } }[];
};

export default function PersonPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { data, isLoading, error } = useQuery({ queryKey: ['person', id], queryFn: () => api<Detail>(`/users/${id}`) });
  if (error) return <Empty art="search" title="Person not found" />;
  if (isLoading || !data) return <Skeleton className="h-80" />;
  const { user: u, bookings, certifications } = data;
  const noShows = bookings.filter((b) => b.status === 'no_show').length;

  return (
    <>
      <Link href="/people" className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-muted hover:text-ink">
        <ArrowLeft className="size-3.5" /> People
      </Link>
      <div className="mb-6 flex items-center gap-4">
        <Avatar name={u.name} size={64} />
        <div>
          <h1 className="font-serif text-[36px] leading-none">{u.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-muted">
            <Badge>{u.roleLabel}</Badge>
            <StatusBadge status={u.status} />
            {u.title && <span>{u.title}</span>}
            <span>· {u.email}</span>
          </div>
        </div>
      </div>
      <section className="mb-6 grid grid-cols-3 overflow-hidden rounded-lg border border-line bg-surface [&>*:not(:last-child)]:border-r [&>*]:border-line">
        <Readout label="Reliability" value={u.reliability} unit="%" tone={u.reliability < 80 ? 'danger' : u.reliability < 90 ? 'warn' : 'ok'} />
        <Readout label="Certifications" value={certifications.length} />
        <Readout label="No-shows (recent)" value={noShows} tone={noShows ? 'warn' : undefined} />
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <Panel title="Certified instruments" padded={false}>
          {!certifications.length ? (
            <p className="px-4 py-6 text-[13px] text-muted">Not certified on any gated instrument.</p>
          ) : (
            <ul className="divide-y divide-line">
              {certifications.map((c) => {
                const d = daysUntil(c.expiresAt)!;
                return (
                  <li key={c._id} className="flex items-center gap-3 px-4 py-2.5 text-[13px]">
                    <Link href={`/equipment/${c.equipment._id}`} className="min-w-0 flex-1 truncate hover:underline">
                      {c.equipment.name}
                    </Link>
                    <Specimen>{c.equipment.assetTag}</Specimen>
                    <span className={cn('w-24 text-right font-mono text-[12px]', d < 0 ? 'text-danger' : d < 30 ? 'text-warn' : 'text-muted')}>{d < 0 ? 'expired' : fmtDate(c.expiresAt)}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
        <Panel title="Recent bookings" padded={false}>
          {!bookings.length ? (
            <p className="px-4 py-6 text-[13px] text-muted">No bookings yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {bookings.map((b) => (
                <li key={b._id} className="flex items-center gap-3 px-4 py-2.5 text-[13px]">
                  <span className="w-[120px] shrink-0 font-mono text-[12px] text-muted">{fmtWhen(b.start)}</span>
                  <span className="min-w-0 flex-1 truncate">{b.equipment.name}</span>
                  <StatusBadge status={b.status} />
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}
