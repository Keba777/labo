'use client';
import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ApiError, post } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';

function Reset() {
  const token = useSearchParams().get('token') ?? '';
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (done)
    return (
      <>
        <h1 className="font-serif text-[40px] leading-none">Password updated</h1>
        <p className="mt-4 text-[13.5px] text-muted">All other sessions were signed out.</p>
        <Link href="/login" className="mt-6 inline-block">
          <Button variant="primary">Sign in</Button>
        </Link>
      </>
    );

  return (
    <>
      <h1 className="font-serif text-[40px] leading-none tracking-[-0.015em]">Choose a new password</h1>
      <form
        className="mt-8 grid gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (pw !== pw2) return setError("Passwords don't match");
          setBusy(true);
          setError('');
          try {
            await post('/auth/reset', { token, password: pw });
            setDone(true);
          } catch (err) {
            setError(err instanceof ApiError ? (err.fields.password ?? err.message) : 'Something went wrong');
          } finally {
            setBusy(false);
          }
        }}
      >
        <Field label="New password" hint="At least 8 characters">
          <Input type="password" required minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} className="h-10" autoComplete="new-password" />
        </Field>
        <Field label="Repeat password" error={error}>
          <Input type="password" required value={pw2} onChange={(e) => setPw2(e.target.value)} className="h-10" autoComplete="new-password" />
        </Field>
        <Button variant="primary" size="lg" loading={busy} className="w-full justify-center" disabled={!token}>
          Update password
        </Button>
        {!token && <p className="text-[13px] text-danger">This link is missing its token.</p>}
      </form>
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Reset />
    </Suspense>
  );
}
