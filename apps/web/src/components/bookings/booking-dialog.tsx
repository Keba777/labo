'use client';
import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { Certificate, LockSimple, ShieldCheck, Warning } from '@phosphor-icons/react';
import { ApiError, api, post } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { Equipment, Person, Project } from '@/lib/types';
import { cn, duration, fmtMins, num } from '@/lib/utils';
import { Modal } from '@/components/ui/overlay';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form';

export interface BookingDraft {
  equipment?: string;
  start?: Date;
  end?: Date;
}

const toDate = (d: Date) => format(d, 'yyyy-MM-dd');
const toTime = (d: Date) => format(d, 'HH:mm');

export function BookingDialog({ open, onOpenChange, draft }: { open: boolean; onOpenChange: (v: boolean) => void; draft: BookingDraft }) {
  const qc = useQueryClient();
  const { can, me } = useSession();
  const { data: eqData } = useQuery({ queryKey: ['equipment', 'all'], queryFn: () => api<{ items: Equipment[] }>('/equipment'), enabled: open });
  const { data: projects } = useQuery({ queryKey: ['projects'], queryFn: () => api<{ items: Project[] }>('/projects'), enabled: open });
  const manager = can('booking:bypass-rules');
  const { data: people } = useQuery({ queryKey: ['users'], queryFn: () => api<{ items: Person[] }>('/users'), enabled: open && manager });

  const [equipment, setEquipment] = useState('');
  const [date, setDate] = useState('');
  const [from, setFrom] = useState('09:00');
  const [to, setTo] = useState('10:00');
  const [purpose, setPurpose] = useState('');
  const [project, setProject] = useState('');
  const [repeat, setRepeat] = useState(false);
  const [weeks, setWeeks] = useState(4);
  const [forUser, setForUser] = useState('');
  const [error, setError] = useState<{ code: string; message: string; fields: Record<string, string> } | null>(null);

  useEffect(() => {
    if (!open) return;
    const start = draft.start ?? nextSlot();
    const end = draft.end ?? new Date(start.getTime() + 60 * 60000);
    setEquipment(draft.equipment ?? '');
    setDate(toDate(start));
    setFrom(toTime(start));
    setTo(toTime(end));
    setPurpose('');
    setProject('');
    setRepeat(false);
    setForUser('');
    setError(null);
  }, [open, draft]);

  const eq = eqData?.items.find((e) => e._id === equipment);
  const start = useMemo(() => (date && from ? new Date(`${date}T${from}`) : null), [date, from]);
  const end = useMemo(() => (date && to ? new Date(`${date}T${to}`) : null), [date, to]);
  const minutes = start && end ? (end.getTime() - start.getTime()) / 60000 : 0;
  const myProjects = projects?.items.filter((p) => p.status !== 'completed' && (manager || p.members.some((m) => m._id === me?.user.id))) ?? [];

  const create = useMutation({
    meta: { silent: true },
    mutationFn: () =>
      post<{ items: unknown[] }>('/bookings', {
        equipment,
        start: start!.toISOString(),
        end: end!.toISOString(),
        purpose,
        project: project || undefined,
        repeatWeeks: repeat ? weeks : 0,
        forUser: forUser || undefined,
      }),
    onSuccess: (r) => {
      const pending = eq?.bookingRules.requiresApproval && !manager;
      toast.success(pending ? 'Request sent — a manager will review it' : r.items.length > 1 ? `${r.items.length} weekly sessions booked` : 'Booked', {
        description: `${eq?.name} · ${format(start!, 'EEE d MMM, HH:mm')}`,
      });
      for (const k of ['bookings', 'dashboard', 'board', 'equipment-detail']) qc.invalidateQueries({ queryKey: [k] });
      onOpenChange(false);
    },
    onError: (e) => setError(e instanceof ApiError ? { code: e.code, message: e.message, fields: e.fields } : { code: 'X', message: 'Something went wrong', fields: {} }),
  });

  const gated = eq?.bookingRules.requiresCertification;
  const certified = !!eq?.myCertificationExpiresAt || manager;

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title="New booking"
      description="Reserve instrument time. The slot is held the moment you confirm."
      width="max-w-[560px]"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" loading={create.isPending} disabled={!equipment || !start || !end || minutes <= 0 || (gated && !certified && !forUser)} onClick={() => create.mutate()}>
            {eq?.bookingRules.requiresApproval && !manager ? 'Request booking' : 'Book'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Field label="Instrument">
          <Select value={equipment} onChange={(e) => setEquipment(e.target.value)}>
            <option value="">Choose an instrument…</option>
            {eqData?.items
              .filter((e) => e.status !== 'retired')
              .map((e) => (
                <option key={e._id} value={e._id} disabled={['maintenance', 'out_of_service'].includes(e.status)}>
                  {e.name}
                  {e.bookingRules.requiresCertification && !e.myCertificationExpiresAt && !manager ? '  · training required' : ''}
                  {['maintenance', 'out_of_service'].includes(e.status) ? '  · unavailable' : ''}
                </option>
              ))}
          </Select>
        </Field>

        {eq && (
          <div className="grid gap-1.5 rounded-md border border-line bg-paper px-3 py-2.5 text-[12.5px] text-ink-2">
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <span>
                Max <b className="font-medium text-ink">{fmtMins(eq.bookingRules.maxMinutes)}</b>
              </span>
              <span>
                Buffer <b className="font-medium text-ink">{eq.bookingRules.bufferMinutes} min</b>
              </span>
              <span>
                Up to <b className="font-medium text-ink">{eq.bookingRules.maxDaysAhead} days</b> ahead
              </span>
              {eq.bookingRules.costPerHour > 0 && (
                <span>
                  <b className="font-medium text-ink">{num(eq.bookingRules.costPerHour)} ETB</b>/h internal rate
                </span>
              )}
            </div>
            {gated && (
              <div className={cn('flex items-center gap-1.5', certified ? 'text-ok' : 'text-danger')}>
                {certified ? <Certificate className="size-3.5" /> : <LockSimple className="size-3.5" />}
                {certified
                  ? manager && !eq.myCertificationExpiresAt
                    ? 'Training required — you can book on behalf of certified users'
                    : `You're certified until ${format(new Date(eq.myCertificationExpiresAt!), 'd MMM yyyy')}`
                  : `Training required: ${eq.training.sopTitle || 'ask your lab manager'}`}
              </div>
            )}
            {eq.bookingRules.requiresApproval && !manager && (
              <div className="flex items-center gap-1.5 text-warn">
                <ShieldCheck className="size-3.5" /> A lab manager approves bookings on this instrument
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-[1.3fr_1fr_1fr] gap-3">
          <Field label="Date">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="From">
            <Input type="time" step={900} value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="To" error={minutes <= 0 && date ? 'After start' : undefined}>
            <Input type="time" step={900} value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
        </div>
        {minutes > 0 && (
          <p className="-mt-2 text-[12px] text-muted">
            {duration(start!, end!)}
            {eq && eq.bookingRules.costPerHour > 0 && ` · est. ${num((minutes / 60) * eq.bookingRules.costPerHour)} ETB charged to the project`}
          </p>
        )}

        <Field label="Purpose" hint="Shown to the lab on the timeline">
          <Textarea rows={2} className="min-h-0" value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="e.g. qPCR, DREB2A expression plate 9" maxLength={300} />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Project" hint="Costs roll up to the project">
            <Select value={project} onChange={(e) => setProject(e.target.value)}>
              <option value="">No project</option>
              {myProjects.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.code} · {p.name}
                </option>
              ))}
            </Select>
          </Field>
          {manager && (
            <Field label="Book for">
              <Select value={forUser} onChange={(e) => setForUser(e.target.value)}>
                <option value="">Myself</option>
                {people?.items
                  .filter((p) => p.id !== me?.user.id && p.status === 'active')
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </Select>
            </Field>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Checkbox checked={repeat} onChange={setRepeat} label="Repeat weekly" hint="Same time each week — useful for practical classes" />
          {repeat && (
            <span className="flex items-center gap-2 text-[13px] text-muted">
              for
              <Input type="number" min={1} max={15} value={weeks} onChange={(e) => setWeeks(Math.max(1, Math.min(15, Number(e.target.value))))} className="w-16" />
              more weeks
            </span>
          )}
        </div>

        {error && (
          <div className="flex gap-2.5 rounded-md border border-danger/25 bg-danger-soft px-3 py-2.5 text-[13px] text-danger" role="alert">
            <Warning className="mt-0.5 size-4 shrink-0" />
            <div>
              <div className="font-medium">{error.code === 'SLOT_TAKEN' ? 'That slot is taken' : error.code === 'NOT_CERTIFIED' ? 'Training required' : "Couldn't book"}</div>
              <div className="text-danger/90">{Object.values(error.fields)[0] ?? error.message}</div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

function nextSlot() {
  const d = new Date();
  d.setMinutes(Math.ceil((d.getMinutes() + 30) / 15) * 15, 0, 0);
  return d;
}
