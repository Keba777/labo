'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Check, Clock, X } from '@phosphor-icons/react';
import { api, post } from '@/lib/api';
import { useSession } from '@/lib/session';
import { cn, fmtDate } from '@/lib/utils';
import { Avatar, Empty, PageHeader, Panel, SkeletonRows } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { Input, Segmented, Textarea } from '@/components/ui/form';
import { Modal } from '@/components/ui/overlay';

type CellState = 'certified' | 'expiring' | 'expired' | 'none';
type Cell = { state: CellState; id?: string; expiresAt?: string; certifiedAt?: string; by?: string };
type Matrix = {
  equipment: { _id: string; name: string; assetTag: string; category: string; training: { sopTitle: string; validityDays: number } }[];
  users: { id: string; name: string; title: string; role: string; roleLabel: string; cells: Record<string, Cell> }[];
};

export default function TrainingPage() {
  const { lab, can, me } = useSession();
  const certify = can('training:certify');
  const [view, setView] = useState('all');
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<{ user: Matrix['users'][number]; eq: Matrix['equipment'][number]; cell: Cell } | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ['cert-matrix', lab?.id], queryFn: () => api<Matrix>('/certifications/matrix') });

  const users = useMemo(() => {
    const s = q.toLowerCase();
    return (data?.users ?? []).filter(
      (u) =>
        (!s || u.name.toLowerCase().includes(s)) &&
        (view === 'all' || (view === 'mine' ? u.id === me?.user.id : Object.values(u.cells).some((c) => c.state === 'expiring' || c.state === 'expired'))),
    );
  }, [data, q, view, me]);

  const counts = useMemo(() => {
    const all = (data?.users ?? []).flatMap((u) => Object.values(u.cells));
    return { certified: all.filter((c) => c.state === 'certified').length, expiring: all.filter((c) => c.state === 'expiring').length, expired: all.filter((c) => c.state === 'expired').length };
  }, [data]);

  return (
    <>
      <PageHeader
        title="Training"
        description="Who is cleared to run what. Certifications expire, and an expired one locks the instrument for that person until they are re-trained."
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a person…" className="max-w-[240px]" />
        <Segmented
          value={view}
          onChange={setView}
          options={[
            { value: 'all', label: 'Everyone' },
            { value: 'attention', label: 'Needs renewal' },
            { value: 'mine', label: 'Me' },
          ]}
        />
        <div className="ml-auto flex items-center gap-4 text-[12.5px] text-muted">
          <Legend state="certified" label={`${counts.certified} valid`} />
          <Legend state="expiring" label={`${counts.expiring} expiring`} />
          <Legend state="expired" label={`${counts.expired} expired`} />
        </div>
      </div>

      {isLoading ? (
        <Panel padded={false}>
          <SkeletonRows rows={8} />
        </Panel>
      ) : !data?.equipment.length ? (
        <Empty art="check" title="No instruments require training" />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="text-[13px]">
            <thead>
              <tr className="border-b border-line">
                <th className="sticky left-0 z-10 min-w-[220px] bg-surface px-4 py-3 text-left text-[11.5px] font-medium uppercase tracking-[0.06em] text-faint">Person</th>
                {data.equipment.map((e) => (
                  <th key={e._id} className="h-[150px] w-[52px] min-w-[52px] border-l border-line align-bottom">
                    <Link href={`/equipment/${e._id}`} className="mx-auto mb-3 block w-5 whitespace-nowrap text-left text-[12px] font-medium text-ink-2 [writing-mode:vertical-rl] rotate-180 hover:text-ink" title={e.training.sopTitle}>
                      {e.name}
                    </Link>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className="border-b border-line last:border-0 hover:bg-surface-2/50">
                  <td className="sticky left-0 z-10 bg-surface px-4 py-2">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={u.name} size={26} />
                      <div className="min-w-0">
                        <div className="truncate font-medium">{u.name}</div>
                        <div className="truncate text-[11.5px] text-muted">{u.roleLabel}</div>
                      </div>
                    </div>
                  </td>
                  {data.equipment.map((e) => {
                    const c = u.cells[e._id];
                    return (
                      <td key={e._id} className="border-l border-line p-1 text-center">
                        <button
                          disabled={!certify}
                          onClick={() => setPick({ user: u, eq: e, cell: c })}
                          title={c.state === 'none' ? 'Not certified' : `${c.state} — until ${fmtDate(c.expiresAt)}`}
                          className={cn('mx-auto grid size-9 place-items-center rounded-md transition-colors', certify && 'hover:ring-1 hover:ring-line-2', CELL[c.state])}
                        >
                          <CellIcon state={c.state} />
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <CertDialog pick={pick} onClose={() => setPick(null)} />
    </>
  );
}

const CELL: Record<CellState, string> = {
  certified: 'bg-ok-soft text-ok',
  expiring: 'bg-warn-soft text-warn',
  expired: 'bg-danger-soft text-danger',
  none: 'text-line-2',
};

function CellIcon({ state }: { state: CellState }) {
  if (state === 'certified') return <Check className="size-4" weight="bold" />;
  if (state === 'expiring') return <Clock className="size-4" weight="bold" />;
  if (state === 'expired') return <X className="size-4" weight="bold" />;
  return <span className="size-1.5 rounded-full bg-current" />;
}

function Legend({ state, label }: { state: CellState; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn('grid size-5 place-items-center rounded', CELL[state])}>
        <CellIcon state={state} />
      </span>
      {label}
    </span>
  );
}

function CertDialog({ pick, onClose }: { pick: { user: Matrix['users'][number]; eq: Matrix['equipment'][number]; cell: Cell } | null; onClose: () => void }) {
  const qc = useQueryClient();
  const [note, setNote] = useState('');
  const done = (msg: string) => {
    toast.success(msg);
    qc.invalidateQueries({ queryKey: ['cert-matrix'] });
    qc.invalidateQueries({ queryKey: ['equipment-detail'] });
    setNote('');
    onClose();
  };
  const grant = useMutation({ mutationFn: () => post('/certifications', { user: pick!.user.id, equipment: pick!.eq._id, note: note || undefined }), onSuccess: () => done(`${pick!.user.name} certified on ${pick!.eq.name}`) });
  const revoke = useMutation({ mutationFn: () => post(`/certifications/${pick!.cell.id}/revoke`, { note: note || undefined }), onSuccess: () => done('Certification revoked') });
  if (!pick) return null;
  const { user, eq, cell } = pick;
  const has = cell.state !== 'none';
  return (
    <Modal
      open
      onOpenChange={(v) => !v && onClose()}
      title={`${user.name} · ${eq.name}`}
      description={eq.training.sopTitle ? `Module: ${eq.training.sopTitle}` : undefined}
      footer={
        <>
          {has && cell.state !== 'expired' && (
            <Button variant="danger" loading={revoke.isPending} onClick={() => revoke.mutate()}>
              Revoke
            </Button>
          )}
          <Button variant="primary" loading={grant.isPending} onClick={() => grant.mutate()}>
            {has ? 'Renew' : 'Certify'} for {eq.training.validityDays} days
          </Button>
        </>
      }
    >
      <div className="grid gap-3 text-[13px]">
        {has ? (
          <p className="text-ink-2">
            Certified {fmtDate(cell.certifiedAt)}
            {cell.by && ` by ${cell.by}`}. {cell.state === 'expired' ? 'Expired' : 'Valid until'} <b className="font-medium">{fmtDate(cell.expiresAt)}</b>.
          </p>
        ) : (
          <p className="text-ink-2">Confirm that {user.name.split(' ')[0]} completed the training and a supervised run. They'll be notified and can book straight away.</p>
        )}
        <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (optional) — e.g. supervised run on 14 Nov" />
      </div>
    </Modal>
  );
}
