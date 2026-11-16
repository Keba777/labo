'use client';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { motion } from 'motion/react';
import { ApiError, api, post } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';
import { cn } from '@/lib/utils';

const DEMO = [
  { email: 'yonas@labo.dev', role: 'Lab manager' },
  { email: 'meron@labo.dev', role: 'Technician' },
  { email: 'dawit@labo.dev', role: 'Researcher' },
  { email: 'liya@labo.dev', role: 'Student' },
  { email: 'rahel@labo.dev', role: 'Auditor' },
  { email: 'hanna@labo.dev', role: 'Admin' },
];

function LoginForm() {
  const router = useRouter();
  const next = useSearchParams().get('next') || '/dashboard';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e?: React.FormEvent, creds?: { email: string; password: string }) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post('/auth/login', creds ?? { email, password });
      await api('/auth/me', { lab: null });
      router.replace(next.startsWith('/') ? next : '/dashboard');
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reach the server');
      setBusy(false);
    }
  };

  return (
    <>
      <h1 className="font-serif text-[40px] leading-none tracking-[-0.015em]">Sign in</h1>
      <p className="mt-3 text-[13.5px] text-muted">Use the account your lab manager invited you with.</p>

      <form onSubmit={submit} className="mt-8 grid gap-4">
        <Field label="Email" htmlFor="email">
          <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@university.edu.et" className="h-10" />
        </Field>
        <Field
          label={
            <span className="flex justify-between">
              Password
              <Link href="/forgot-password" className="font-normal text-muted hover:text-ink">
                Forgot?
              </Link>
            </span>
          }
          htmlFor="password"
        >
          <Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="h-10" />
        </Field>
        {error && (
          <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="rounded-md border border-danger/25 bg-danger-soft px-3 py-2 text-[13px] text-danger" role="alert">
            {error}
          </motion.p>
        )}
        <Button type="submit" variant="primary" size="lg" loading={busy} className="mt-1 w-full justify-center">
          Sign in
        </Button>
      </form>

      <div className="mt-10">
        <div className="mb-2.5 flex items-center gap-3 text-[11.5px] font-medium uppercase tracking-[0.08em] text-faint">
          Demo accounts <span className="h-px flex-1 bg-line" />
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {DEMO.map((d) => (
            <button
              key={d.email}
              disabled={busy}
              onClick={() => {
                setEmail(d.email);
                setPassword('labo1234');
                submit(undefined, { email: d.email, password: 'labo1234' });
              }}
              className={cn('flex flex-col items-start rounded-md border border-line bg-surface px-2.5 py-2 text-left transition-colors hover:border-line-2 hover:bg-surface-2')}
            >
              <span className="text-[12.5px] font-medium text-ink">{d.role}</span>
              <span className="font-mono text-[11px] text-muted">{d.email}</span>
            </button>
          ))}
        </div>
        <p className="mt-2 text-[12px] text-faint">
          Password for all: <span className="font-mono">labo1234</span>
        </p>
      </div>
    </>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
