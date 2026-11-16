'use client';
import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { ApiError, api, post } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { Skeleton } from '@/components/ui/misc';

function Accept() {
  const token = useSearchParams().get('token') ?? '';
  const router = useRouter();
  const { data, error, isLoading } = useQuery({
    queryKey: ['invite', token],
    queryFn: () => api<{ email: string; name: string; lab: string; role: string }>(`/auth/invite/${encodeURIComponent(token)}`, { lab: null }),
    enabled: !!token,
    retry: false,
  });
  const [name, setName] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<Record<string, string>>({});

  useEffect(() => {
    if (data?.name) setName(data.name);
  }, [data]);

  if (isLoading) return <Skeleton className="h-48 w-full" />;
  if (error || !token)
    return (
      <>
        <h1 className="font-serif text-[40px] leading-none">Invitation expired</h1>
        <p className="mt-4 text-[13.5px] text-muted">{error instanceof Error ? error.message : 'This link is invalid.'} Ask your lab manager to send a new one.</p>
      </>
    );

  return (
    <>
      <p className="text-[12.5px] font-medium text-accent">{data?.role}</p>
      <h1 className="mt-2 font-serif text-[40px] leading-[1.05] tracking-[-0.015em]">Join {data?.lab}</h1>
      <p className="mt-3 text-[13.5px] text-muted">
        Set up your account for <span className="font-mono text-ink">{data?.email}</span>.
      </p>
      <form
        className="mt-8 grid gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setErr({});
          try {
            await post('/auth/accept-invite', { token, name, password: pw });
            router.replace('/dashboard');
            router.refresh();
          } catch (e2) {
            setErr(e2 instanceof ApiError ? { ...e2.fields, _: e2.message } : { _: 'Something went wrong' });
            setBusy(false);
          }
        }}
      >
        <Field label="Full name" error={err.name}>
          <Input required value={name} onChange={(e) => setName(e.target.value)} className="h-10" />
        </Field>
        <Field label="Password" hint="At least 8 characters" error={err.password}>
          <Input type="password" required minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} className="h-10" autoComplete="new-password" />
        </Field>
        {err._ && !err.password && !err.name && <p className="text-[13px] text-danger">{err._}</p>}
        <Button variant="primary" size="lg" loading={busy} className="w-full justify-center">
          Create account
        </Button>
      </form>
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Accept />
    </Suspense>
  );
}
