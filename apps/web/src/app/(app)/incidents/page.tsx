'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { CheckSquare, Plus, Square, WarningOctagon } from '@phosphor-icons/react';
import { ApiError, api, patch, post } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { Location } from '@/lib/types';
import { cn, fmtWhen } from '@/lib/utils';
import { Empty, PageHeader, Panel, SkeletonRows } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { Field, Input, Segmented, Select, Textarea } from '@/components/ui/form';
import { Badge, Specimen, StatusBadge } from '@/components/ui/badge';
import { Drawer, Modal } from '@/components/ui/overlay';

type Incident = {
  _id: string;
  code: string;
  type: string;
  severity: 'minor' | 'moderate' | 'major' | 'critical';
  status: 'open' | 'investigating' | 'closed';
  title: string;
  description: string;
  occurredAt: string;
  reportedBy?: { name: string };
  location?: { name: string; path: string };
  actions: { _id: string; text: string; done: boolean; at: string }[];
};
const SEV_TONE = { minor: 'neutral', moderate: 'warn', major: 'danger', critical: 'danger' } as const;
const TYPES: Record<string, string> = { spill: 'Chemical spill', injury: 'Injury', exposure: 'Exposure', fire: 'Fire', equipment: 'Equipment', near_miss: 'Near miss', other: 'Other' };

export default function IncidentsPage() {
  const { lab, can } = useSession();
  const [filter, setFilter] = useState('active');
  const [report, setReport] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const { data, isLoading } = useQuery({ queryKey: ['incidents', lab?.id], queryFn: () => api<{ items: Incident[] }>('/incidents') });
  const items = (data?.items ?? []).filter((i) => filter === 'all' || (filter === 'active' ? i.status !== 'closed' : i.status === 'closed'));
  const open = data?.items.find((i) => i._id === openId) ?? null;

  return (
    <>
      <PageHeader
        title="Incidents"
        description="Spills, exposures and near misses. Reporting a near miss is how the next accident is prevented — no blame."
        actions={
          can('incident:write') && (
            <Button variant="primary" onClick={() => setReport(true)}>
              <Plus className="size-4" /> Report incident
            </Button>
          )
        }
      />
      <Segmented
        className="mb-4"
        value={filter}
        onChange={setFilter}
        options={[
          { value: 'active', label: 'Open' },
          { value: 'closed', label: 'Closed' },
          { value: 'all', label: 'All' },
        ]}
      />
      {isLoading ? (
        <Panel padded={false}>
          <SkeletonRows />
        </Panel>
      ) : !items.length ? (
        <Empty art="check" title="Nothing to report">
          No incidents in this view.
        </Empty>
      ) : (
        <div className="overflow-hidden rounded-lg border border-line bg-surface">
          {items.map((i) => {
            const done = i.actions.filter((a) => a.done).length;
            return (
              <button key={i._id} onClick={() => setOpenId(i._id)} className="flex w-full items-start gap-4 border-b border-line px-4 py-3.5 text-left last:border-0 hover:bg-surface-2/60">
                <WarningOctagon className={cn('mt-0.5 size-5 shrink-0', i.severity === 'minor' ? 'text-faint' : i.severity === 'moderate' ? 'text-warn' : 'text-danger')} weight={i.severity === 'critical' ? 'fill' : 'regular'} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11.5px] text-faint">{i.code}</span>
                    <span className="text-[13.5px] font-medium">{i.title}</span>
                  </div>
                  <div className="mt-0.5 text-[12.5px] text-muted">
                    {TYPES[i.type]} · {i.location?.name ?? 'Location not given'} · {fmtWhen(i.occurredAt)} · reported by {i.reportedBy?.name}
                  </div>
                </div>
                {i.actions.length > 0 && (
                  <span className="hidden font-mono text-[12px] text-muted sm:block">
                    {done}/{i.actions.length} actions
                  </span>
                )}
                <Badge tone={SEV_TONE[i.severity]}>{i.severity}</Badge>
                <StatusBadge status={i.status} />
              </button>
            );
          })}
        </div>
      )}
      <ReportIncident open={report} onOpenChange={setReport} />
      <IncidentDrawer incident={open} onClose={() => setOpenId(null)} />
    </>
  );
}

function ReportIncident({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const { data: locs } = useQuery({ queryKey: ['locations'], queryFn: () => api<{ items: Location[] }>('/locations'), enabled: open });
  const blank = { type: 'spill', severity: 'minor', title: '', description: '', location: '', occurredAt: '' };
  const [f, setF] = useState(blank);
  const save = useMutation({
    mutationFn: () => post<Incident>('/incidents', { ...f, location: f.location || undefined, occurredAt: f.occurredAt || undefined }),
    onSuccess: (i) => {
      toast.success(`${i.code} reported`, { description: 'Lab managers have been notified.' });
      qc.invalidateQueries({ queryKey: ['incidents'] });
      onOpenChange(false);
      setF(blank);
    },
  });
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="Report an incident"
      description="If anyone is hurt, get help first. Fill this in once it's safe."
      footer={
        <Button variant="primary" loading={save.isPending} disabled={f.title.length < 4} onClick={() => save.mutate()}>
          Submit report
        </Button>
      }
    >
      <div className="grid gap-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type">
            <Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
              {Object.entries(TYPES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Severity">
            <Select value={f.severity} onChange={(e) => setF({ ...f, severity: e.target.value })}>
              <option value="minor">Minor</option>
              <option value="moderate">Moderate</option>
              <option value="major">Major</option>
              <option value="critical">Critical</option>
            </Select>
          </Field>
        </div>
        <Field label="What happened, in one line">
          <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="~50 mL phenol spilled in fume hood 2" />
        </Field>
        <Field label="Details">
          <Textarea rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Sequence of events, who was involved, immediate response…" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Where">
            <Select value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })}>
              <option value="">—</option>
              {locs?.items
                .filter((l) => l.type === 'room')
                .map((l) => (
                  <option key={l._id} value={l._id}>
                    {l.name}
                  </option>
                ))}
            </Select>
          </Field>
          <Field label="When">
            <Input type="datetime-local" value={f.occurredAt} onChange={(e) => setF({ ...f, occurredAt: e.target.value })} />
          </Field>
        </div>
      </div>
    </Modal>
  );
}

function IncidentDrawer({ incident: i, onClose }: { incident: Incident | null; onClose: () => void }) {
  const qc = useQueryClient();
  const { can } = useSession();
  const manage = can('incident:manage');
  const [action, setAction] = useState('');
  const [err, setErr] = useState('');
  const save = useMutation({
    meta: { silent: true },
    mutationFn: (body: Record<string, unknown>) => patch(`/incidents/${i!._id}`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['incidents'] });
      setAction('');
      setErr('');
    },
    onError: (e) => setErr(e instanceof ApiError ? e.message : 'Failed'),
  });
  return (
    <Drawer
      open={!!i}
      onOpenChange={(v) => !v && onClose()}
      title={i?.title}
      subtitle={i && <Specimen>{i.code}</Specimen>}
      footer={
        i &&
        manage && (
          <>
            {i.status === 'open' && <Button onClick={() => save.mutate({ status: 'investigating' })}>Start investigation</Button>}
            {i.status !== 'closed' && (
              <Button variant="primary" loading={save.isPending} onClick={() => save.mutate({ status: 'closed' })}>
                Close incident
              </Button>
            )}
          </>
        )
      }
    >
      {i && (
        <div className="grid gap-5">
          <div className="flex items-center gap-2">
            <StatusBadge status={i.status} />
            <Badge tone={SEV_TONE[i.severity]}>{i.severity}</Badge>
            <Badge>{TYPES[i.type]}</Badge>
          </div>
          <p className="text-[12.5px] text-muted">
            {fmtWhen(i.occurredAt)} · {i.location?.path ?? 'location not given'} · reported by {i.reportedBy?.name}
          </p>
          {i.description && <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-ink-2">{i.description}</p>}
          <div>
            <h4 className="mb-2 text-[11.5px] font-medium uppercase tracking-[0.08em] text-faint">Corrective actions</h4>
            {!i.actions.length && <p className="text-[13px] text-muted">None yet.</p>}
            <ul className="grid gap-1.5">
              {i.actions.map((a) => (
                <li key={a._id}>
                  <button disabled={!manage || i.status === 'closed'} onClick={() => save.mutate({ toggleAction: a._id })} className="flex w-full items-start gap-2 text-left text-[13px]">
                    {a.done ? <CheckSquare className="mt-0.5 size-4 shrink-0 text-ok" weight="fill" /> : <Square className="mt-0.5 size-4 shrink-0 text-faint" />}
                    <span className={cn(a.done && 'text-muted line-through')}>{a.text}</span>
                  </button>
                </li>
              ))}
            </ul>
            {manage && i.status !== 'closed' && (
              <div className="mt-3 flex gap-2">
                <Input value={action} onChange={(e) => setAction(e.target.value)} placeholder="e.g. Add spill kit to fume hood 2" onKeyDown={(e) => e.key === 'Enter' && action.length > 1 && save.mutate({ addAction: action })} />
                <Button disabled={action.length < 2} onClick={() => save.mutate({ addAction: action })}>
                  Add
                </Button>
              </div>
            )}
          </div>
          {err && <p className="text-[13px] text-danger">{err}</p>}
        </div>
      )}
    </Drawer>
  );
}
