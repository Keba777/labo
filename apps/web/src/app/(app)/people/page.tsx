'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Copy, UserPlus } from '@phosphor-icons/react';
import { ApiError, api, patch, post } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { Person } from '@/lib/types';
import { ago, cn } from '@/lib/utils';
import { Avatar, PageHeader, Panel, SkeletonRows } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { Field, Input, Segmented, Select } from '@/components/ui/form';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/overlay';
import { ROLE_OPTIONS } from '@/lib/labels';


export default function PeoplePage() {
  const { lab, can, me } = useSession();
  const qc = useQueryClient();
  const manage = can('users:manage');
  const [role, setRole] = useState('all');
  const [q, setQ] = useState('');
  const [invite, setInvite] = useState(false);
  const { data, isLoading } = useQuery({ queryKey: ['users', lab?.id], queryFn: () => api<{ items: Person[] }>('/users') });
  const items = useMemo(() => (data?.items ?? []).filter((p) => (role === 'all' || p.role === role) && (!q || `${p.name} ${p.email}`.toLowerCase().includes(q.toLowerCase()))), [data, role, q]);
  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, string> }) => patch(`/users/${id}`, body),
    onSuccess: () => {
      toast.success('Updated');
      qc.invalidateQueries({ queryKey: ['users'] });
    },
  });

  return (
    <>
      <PageHeader
        title="People"
        description={`${data?.items.length ?? '–'} members of ${lab?.name}. Roles are per lab — someone can manage one lab and be a researcher in another.`}
        actions={
          can('users:invite') && (
            <Button variant="primary" onClick={() => setInvite(true)}>
              <UserPlus className="size-4" /> Invite
            </Button>
          )
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or email…" className="max-w-[260px]" />
        <Segmented value={role} onChange={setRole} options={[{ value: 'all', label: 'All' }, ...ROLE_OPTIONS.filter((r) => r.value !== 'admin').map((r) => ({ value: r.value, label: r.label.replace('Lab ', '') }))]} />
      </div>
      {isLoading ? (
        <Panel padded={false}>
          <SkeletonRows />
        </Panel>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full min-w-[820px] text-[13px]">
            <thead>
              <tr className="border-b border-line text-left text-[11.5px] uppercase tracking-[0.06em] text-faint">
                <th className="px-4 py-2.5 font-medium">Person</th>
                <th className="px-4 py-2.5 font-medium">Role</th>
                <th className="px-4 py-2.5 text-right font-medium">Certified on</th>
                <th className="px-4 py-2.5 text-right font-medium">Reliability</th>
                <th className="px-4 py-2.5 font-medium">Last seen</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {items.map((p) => {
                const self = p.id === me?.user.id;
                return (
                  <tr key={p.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-2.5">
                      <Link href={`/people/${p.id}`} className="flex items-center gap-3 hover:underline">
                        <Avatar name={p.name} size={30} />
                        <div className="min-w-0">
                          <div className="font-medium">
                            {p.name} {self && <span className="text-[11.5px] font-normal text-muted">(you)</span>}
                          </div>
                          <div className="truncate text-[12px] text-muted">{p.title || p.email}</div>
                        </div>
                      </Link>
                    </td>
                    <td className="px-4 py-2.5">
                      {manage && !self ? (
                        <Select value={p.role} onChange={(e) => update.mutate({ id: p.id, body: { role: e.target.value } })} className="h-8 w-[150px] text-[12.5px]">
                          {ROLE_OPTIONS.map((r) => (
                            <option key={r.value} value={r.value}>
                              {r.label}
                            </option>
                          ))}
                        </Select>
                      ) : (
                        <Badge>{p.roleLabel}</Badge>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">{p.certifications}</td>
                    <td className={cn('px-4 py-2.5 text-right font-mono', p.reliability < 80 ? 'text-danger' : p.reliability < 90 ? 'text-warn' : '')}>{p.reliability}%</td>
                    <td className="px-4 py-2.5 text-[12.5px] text-muted">{p.lastLoginAt ? ago(p.lastLoginAt) : 'never'}</td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <StatusBadge status={p.status} />
                        {manage && !self && p.status !== 'invited' && (
                          <button className="text-[12px] text-muted underline-offset-4 hover:text-ink hover:underline" onClick={() => update.mutate({ id: p.id, body: { status: p.status === 'active' ? 'suspended' : 'active' } })}>
                            {p.status === 'active' ? 'Suspend' : 'Reactivate'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-3 text-[12px] text-faint">Reliability drops with every no-show and recovers with completed sessions. Below 80% bookings need approval.</p>
      <InviteDialog open={invite} onOpenChange={setInvite} />
    </>
  );
}

function InviteDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const { lab } = useSession();
  const [f, setF] = useState({ name: '', email: '', role: 'student', title: '' });
  const [link, setLink] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    meta: { silent: true },
    mutationFn: () => post<{ inviteUrl?: string; added?: boolean }>('/users/invite', f),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['users'] });
      if (r.added) {
        toast.success(`${f.name} added to ${lab?.name}`);
        onOpenChange(false);
      } else {
        setLink(r.inviteUrl ?? '');
        toast.success('Invitation sent');
      }
    },
    onError: (e) => e instanceof ApiError && setErrors({ ...e.fields, _: e.message }),
  });
  const close = (v: boolean) => {
    onOpenChange(v);
    if (!v) {
      setLink('');
      setErrors({});
      setF({ name: '', email: '', role: 'student', title: '' });
    }
  };
  return (
    <Modal
      open={open}
      onOpenChange={close}
      title={link ? 'Invitation sent' : `Invite to ${lab?.name}`}
      description={link ? `${f.name} gets an email with this link. It expires in 7 days.` : undefined}
      footer={
        link ? (
          <Button variant="primary" onClick={() => close(false)}>
            Done
          </Button>
        ) : (
          <Button variant="primary" loading={save.isPending} disabled={!f.name || !f.email} onClick={() => save.mutate()}>
            Send invitation
          </Button>
        )
      }
    >
      {link ? (
        <div className="flex items-center gap-2 rounded-md border border-line bg-surface-2/50 p-2">
          <code className="min-w-0 flex-1 truncate font-mono text-[12px]">{link}</code>
          <Button
            size="sm"
            onClick={() => {
              navigator.clipboard.writeText(link);
              toast.success('Link copied');
            }}
          >
            <Copy className="size-3.5" /> Copy
          </Button>
        </div>
      ) : (
        <div className="grid gap-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Full name" error={errors.name}>
              <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            </Field>
            <Field label="Email" error={errors.email}>
              <Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
            </Field>
          </div>
          <Field label="Title" hint="e.g. MSc student, Molecular Biology">
            <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
          </Field>
          <Field label="Role">
            <div className="grid gap-1.5">
              {ROLE_OPTIONS.map((r) => (
                <label key={r.value} className={cn('flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2', f.role === r.value ? 'border-ink bg-surface-2/60' : 'border-line hover:bg-surface-2/40')}>
                  <input type="radio" name="role" checked={f.role === r.value} onChange={() => setF({ ...f, role: r.value })} className="accent-[var(--ink)]" />
                  <span className="text-[13px] font-medium">{r.label}</span>
                  <span className="text-[12px] text-muted">{r.hint}</span>
                </label>
              ))}
            </div>
          </Field>
          {errors._ && <p className="text-[13px] text-danger">{errors._}</p>}
        </div>
      )}
    </Modal>
  );
}
