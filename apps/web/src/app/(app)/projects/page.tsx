'use client';
import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { toast } from 'sonner';
import { Plus } from '@phosphor-icons/react';
import { ApiError, api, post } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { Person, Project } from '@/lib/types';
import { cn, fmtDate, num } from '@/lib/utils';
import { Avatar, Empty, PageHeader, Skeleton } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { Field, Input, Select, Textarea } from '@/components/ui/form';
import { StatusBadge } from '@/components/ui/badge';
import { Drawer } from '@/components/ui/overlay';

export default function ProjectsPage() {
  const { lab, can } = useSession();
  const [open, setOpen] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ['projects', lab?.id], queryFn: () => api<{ items: Project[] }>('/projects') });

  return (
    <>
      <PageHeader
        title="Projects"
        description="Research projects tie bookings, reagents and samples together — so every birr of instrument time is accounted for."
        actions={
          can('project:write') && (
            <Button variant="primary" onClick={() => setOpen(true)}>
              <Plus className="size-4" /> New project
            </Button>
          )
        }
      />
      {isLoading ? (
        <div className="grid gap-3 md:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-44" />
          ))}
        </div>
      ) : !data?.items.length ? (
        <Empty art="flask" title="No projects yet" />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {data.items.map((p, i) => (
            <motion.div key={p._id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
              <Link href={`/projects/${p._id}`} className={cn('group flex h-full flex-col rounded-lg border border-line bg-surface p-5 transition-colors hover:border-line-2', p.status === 'completed' && 'opacity-70')}>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[12px] text-muted">{p.code}</span>
                  <StatusBadge status={p.status} />
                </div>
                <h3 className="mt-3 font-serif text-[22px] leading-tight group-hover:underline">{p.name}</h3>
                <p className="mt-2 line-clamp-2 text-[13px] leading-relaxed text-muted">{p.summary}</p>
                <div className="flex-1" />
                <div className="mt-5 flex items-center gap-4 border-t border-dashed border-line pt-3 text-[12px] text-muted">
                  <div className="flex -space-x-1.5">
                    {p.members.slice(0, 5).map((m) => (
                      <Avatar key={m._id} name={m.name} size={24} className="ring-2 ring-surface" />
                    ))}
                  </div>
                  <span>Lead {p.lead.name.split(' ')[0]}</span>
                  <span className="ml-auto font-mono">{p.samples} samples</span>
                  {p.budget > 0 && <span className="font-mono">{num(p.budget)} ETB</span>}
                </div>
                {p.endDate && <div className="mt-1 text-right text-[11.5px] text-faint">ends {fmtDate(p.endDate)}</div>}
              </Link>
            </motion.div>
          ))}
        </div>
      )}
      <NewProject open={open} onOpenChange={setOpen} />
    </>
  );
}

function NewProject({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const router = useRouter();
  const { me } = useSession();
  const { data: people } = useQuery({ queryKey: ['users'], queryFn: () => api<{ items: Person[] }>('/users'), enabled: open });
  const [f, setF] = useState({ name: '', summary: '', lead: '', members: [] as string[], status: 'planning', startDate: '', endDate: '', budget: '', funding: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    meta: { silent: true },
    mutationFn: () =>
      post<Project>('/projects', {
        ...f,
        lead: f.lead || me?.user.id,
        budget: f.budget ? Number(f.budget) : undefined,
        startDate: f.startDate || undefined,
        endDate: f.endDate || undefined,
      }),
    onSuccess: (p) => {
      toast.success(`${p.code} created`);
      qc.invalidateQueries({ queryKey: ['projects'] });
      onOpenChange(false);
      router.push(`/projects/${p._id}`);
    },
    onError: (e) => e instanceof ApiError && setErrors({ ...e.fields, _: e.message }),
  });
  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      title="New project"
      footer={
        <Button variant="primary" loading={save.isPending} disabled={f.name.length < 3} onClick={() => save.mutate()}>
          Create project
        </Button>
      }
    >
      <div className="grid gap-4">
        <Field label="Title" error={errors.name}>
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label="Summary">
          <Textarea rows={3} value={f.summary} onChange={(e) => setF({ ...f, summary: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Lead">
            <Select value={f.lead} onChange={(e) => setF({ ...f, lead: e.target.value })}>
              <option value="">Me</option>
              {people?.items.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status">
            <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
              <option value="planning">Planning</option>
              <option value="active">Active</option>
            </Select>
          </Field>
          <Field label="Start">
            <Input type="date" value={f.startDate} onChange={(e) => setF({ ...f, startDate: e.target.value })} />
          </Field>
          <Field label="End">
            <Input type="date" value={f.endDate} onChange={(e) => setF({ ...f, endDate: e.target.value })} />
          </Field>
          <Field label="Budget (ETB)">
            <Input type="number" value={f.budget} onChange={(e) => setF({ ...f, budget: e.target.value })} />
          </Field>
          <Field label="Funding">
            <Input value={f.funding} onChange={(e) => setF({ ...f, funding: e.target.value })} placeholder="Grant / sponsor" />
          </Field>
        </div>
        <Field label="Members">
          <div className="flex flex-wrap gap-1.5">
            {people?.items.map((p) => {
              const on = f.members.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setF({ ...f, members: on ? f.members.filter((x) => x !== p.id) : [...f.members, p.id] })}
                  className={cn('flex items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2.5 text-[12.5px]', on ? 'border-ink bg-ink text-paper' : 'border-line-2 hover:bg-surface-2')}
                >
                  <Avatar name={p.name} size={20} /> {p.name.split(' ')[0]}
                </button>
              );
            })}
          </div>
        </Field>
        {errors._ && <p className="text-[13px] text-danger">{errors._}</p>}
      </div>
    </Drawer>
  );
}
