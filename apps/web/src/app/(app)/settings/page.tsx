'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Desktop, DeviceMobile } from '@phosphor-icons/react';
import { ApiError, api, del, patch, post } from '@/lib/api';
import { useSession } from '@/lib/session';
import { ago } from '@/lib/utils';
import { PageHeader, Panel } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Textarea } from '@/components/ui/form';
import { Badge } from '@/components/ui/badge';

type LabDoc = { _id: string; name: string; code: string; description: string; settings: { bookingBufferMin: number; openFrom: string; openTo: string; noShowGraceMin: number } };

export default function SettingsPage() {
  const { can } = useSession();
  return (
    <>
      <PageHeader title="Settings" />
      <div className="grid max-w-3xl gap-6">
        <Profile />
        <Password />
        <Sessions />
        {can('lab:manage') && <LabSettings />}
      </div>
    </>
  );
}

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-4 md:grid-cols-[220px_1fr]">
      <div>
        <h3 className="text-[13.5px] font-medium">{title}</h3>
        {hint && <p className="mt-1 text-[12.5px] leading-relaxed text-muted">{hint}</p>}
      </div>
      <div>{children}</div>
    </div>
  );
}

function Profile() {
  const { me } = useSession();
  const qc = useQueryClient();
  const [f, setF] = useState({ name: '', title: '', phone: '', email: true });
  useEffect(() => {
    if (me) setF({ name: me.user.name, title: me.user.title, phone: me.user.phone ?? '', email: me.user.notificationPrefs?.email ?? true });
  }, [me]);
  const save = useMutation({
    mutationFn: () => patch('/auth/me', { name: f.name, title: f.title, phone: f.phone, notificationPrefs: { email: f.email } }),
    onSuccess: () => {
      toast.success('Profile saved');
      qc.invalidateQueries({ queryKey: ['me'] });
    },
  });
  return (
    <Panel title="Profile">
      <div className="grid gap-6">
        <Row title="Your details" hint="Shown on bookings, custody records and the audit trail.">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Name">
              <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            </Field>
            <Field label="Title">
              <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
            </Field>
            <Field label="Email">
              <Input value={me?.user.email ?? ''} disabled />
            </Field>
            <Field label="Phone">
              <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="+251 …" />
            </Field>
          </div>
        </Row>
        <Row title="Notifications" hint="In-app notifications are always on.">
          <Checkbox checked={f.email} onChange={(v) => setF({ ...f, email: v })} label="Also email me" hint="Approvals, reminders 30 minutes before a session, assignments and certification changes." />
        </Row>
        <div className="flex justify-end border-t border-line pt-4">
          <Button variant="primary" loading={save.isPending} onClick={() => save.mutate()}>
            Save profile
          </Button>
        </div>
      </div>
    </Panel>
  );
}

function Password() {
  const [f, setF] = useState({ current: '', next: '', confirm: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    meta: { silent: true },
    mutationFn: () => post('/auth/password', { current: f.current, next: f.next }),
    onSuccess: () => {
      toast.success('Password changed', { description: 'Other devices were signed out.' });
      setF({ current: '', next: '', confirm: '' });
      setErrors({});
    },
    onError: (e) => e instanceof ApiError && setErrors({ ...e.fields, _: e.message }),
  });
  const mismatch = f.confirm && f.next !== f.confirm;
  return (
    <Panel title="Password">
      <Row title="Change password" hint="At least 8 characters. Changing it signs you out everywhere else.">
        <div className="grid gap-3">
          <Field label="Current password" error={errors.current}>
            <Input type="password" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="New password" error={errors.next}>
              <Input type="password" autoComplete="new-password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} />
            </Field>
            <Field label="Repeat" error={mismatch ? "Doesn't match" : undefined}>
              <Input type="password" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} />
            </Field>
          </div>
          <div>
            <Button loading={save.isPending} disabled={!f.current || f.next.length < 8 || !!mismatch} onClick={() => save.mutate()}>
              Update password
            </Button>
          </div>
        </div>
      </Row>
    </Panel>
  );
}

function Sessions() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['sessions'], queryFn: () => api<{ items: { id: string; userAgent?: string; ip?: string; createdAt: string; current: boolean }[] }>('/auth/sessions') });
  const revoke = useMutation({
    mutationFn: (id: string) => del(`/auth/sessions/${id}`),
    onSuccess: () => {
      toast.success('Signed out that device');
      qc.invalidateQueries({ queryKey: ['sessions'] });
    },
  });
  const describe = (ua = '') => {
    const browser = /Firefox/.test(ua) ? 'Firefox' : /Edg\//.test(ua) ? 'Edge' : /Chrome/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : ua.startsWith('curl') ? 'curl' : 'Browser';
    const os = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Mac OS/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '';
    return { label: `${browser}${os ? ` on ${os}` : ''}`, mobile: /Android|iPhone/.test(ua) };
  };
  return (
    <Panel title="Signed-in devices" padded={false}>
      <ul className="divide-y divide-line">
        {data?.items.map((s) => {
          const d = describe(s.userAgent);
          const Icon = d.mobile ? DeviceMobile : Desktop;
          return (
            <li key={s.id} className="flex items-center gap-3 px-4 py-3 text-[13px]">
              <Icon className="size-5 text-muted" />
              <div className="min-w-0 flex-1">
                <div className="font-medium">
                  {d.label} {s.current && <Badge tone="ok" className="ml-1.5">This device</Badge>}
                </div>
                <div className="text-[12px] text-muted">
                  {s.ip ?? 'unknown IP'} · signed in {ago(s.createdAt)}
                </div>
              </div>
              {!s.current && (
                <Button size="sm" variant="ghost" onClick={() => revoke.mutate(s.id)}>
                  Sign out
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function LabSettings() {
  const { lab } = useSession();
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ['lab-current', lab?.id], queryFn: () => api<LabDoc>('/labs/current') });
  const [f, setF] = useState<{ name: string; description: string; openFrom: string; openTo: string; noShowGraceMin: number; bookingBufferMin: number } | null>(null);
  useEffect(() => {
    if (data) setF({ name: data.name, description: data.description ?? '', ...data.settings });
  }, [data]);
  const save = useMutation({
    mutationFn: () => patch('/labs/current/settings', { name: f!.name, description: f!.description, settings: { openFrom: f!.openFrom, openTo: f!.openTo, noShowGraceMin: Number(f!.noShowGraceMin), bookingBufferMin: Number(f!.bookingBufferMin) } }),
    onSuccess: () => {
      toast.success('Lab settings saved');
      qc.invalidateQueries({ queryKey: ['lab-current'] });
      qc.invalidateQueries({ queryKey: ['me'] });
    },
  });
  if (!f) return null;
  return (
    <Panel title={`Lab · ${data?.code}`}>
      <div className="grid gap-6">
        <Row title="Identity">
          <div className="grid gap-3">
            <Field label="Lab name">
              <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            </Field>
            <Field label="Description">
              <Textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
            </Field>
          </div>
        </Row>
        <Row title="Booking policy" hint="Applies to every instrument. Bookings outside opening hours need a manager.">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Opens">
              <Input type="time" value={f.openFrom} onChange={(e) => setF({ ...f, openFrom: e.target.value })} />
            </Field>
            <Field label="Closes">
              <Input type="time" value={f.openTo} onChange={(e) => setF({ ...f, openTo: e.target.value })} />
            </Field>
            <Field label="No-show grace (min)" hint="Not checked in by then → slot released">
              <Input type="number" value={f.noShowGraceMin} onChange={(e) => setF({ ...f, noShowGraceMin: +e.target.value })} />
            </Field>
            <Field label="Default buffer (min)">
              <Input type="number" value={f.bookingBufferMin} onChange={(e) => setF({ ...f, bookingBufferMin: +e.target.value })} />
            </Field>
          </div>
        </Row>
        <div className="flex justify-end border-t border-line pt-4">
          <Button variant="primary" loading={save.isPending} onClick={() => save.mutate()}>
            Save lab settings
          </Button>
        </div>
      </div>
    </Panel>
  );
}
