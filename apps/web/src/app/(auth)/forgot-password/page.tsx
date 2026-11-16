'use client';
import { useState } from 'react';
import Link from 'next/link';
import { post, errorMessage } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form';

export default function ForgotPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  return (
    <>
      <h1 className="font-serif text-[40px] leading-none tracking-[-0.015em]">Reset password</h1>
      {sent ? (
        <div className="mt-6 rounded-lg border border-line bg-surface p-4 text-[13.5px] text-ink-2">
          If <span className="font-medium text-ink">{email}</span> has a Labo account, a reset link is on its way. It works for one hour.
          <p className="mt-3 text-[12.5px] text-muted">
            Running locally? Open the dev inbox at{' '}
            <a className="underline" href="http://localhost:8036" target="_blank" rel="noreferrer">
              localhost:8036
            </a>
            .
          </p>
        </div>
      ) : (
        <form
          className="mt-8 grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            try {
              await post('/auth/forgot', { email });
              setSent(true);
            } catch (err) {
              setError(errorMessage(err));
            } finally {
              setBusy(false);
            }
          }}
        >
          <p className="text-[13.5px] text-muted">We'll email you a link to choose a new password.</p>
          <Field label="Email" error={error}>
            <Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="h-10" />
          </Field>
          <Button variant="primary" size="lg" loading={busy} className="w-full justify-center">
            Send reset link
          </Button>
        </form>
      )}
      <Link href="/login" className="mt-6 inline-block text-[13px] text-muted hover:text-ink">
        ← Back to sign in
      </Link>
    </>
  );
}
