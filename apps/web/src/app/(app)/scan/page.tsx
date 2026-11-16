'use client';
import { useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useMutation } from '@tanstack/react-query';
import { Camera, CameraSlash } from '@phosphor-icons/react';
import { ApiError, api } from '@/lib/api';
import { PageHeader, Panel } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/form';

const Scanner = dynamic(() => import('@yudiel/react-qr-scanner').then((m) => m.Scanner), { ssr: false });

export default function ScanPage() {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [camera, setCamera] = useState(false);
  const [err, setErr] = useState('');
  const resolve = useMutation({
    meta: { silent: true },
    mutationFn: (c: string) => api<{ href: string }>(`/scan/${encodeURIComponent(c.trim())}`),
    onSuccess: (r) => router.push(r.href),
    onError: (e) => setErr(e instanceof ApiError ? e.message : 'Lookup failed'),
  });
  const go = (c: string) => {
    if (!c.trim() || resolve.isPending) return;
    setErr('');
    setCode(c);
    resolve.mutate(c);
  };

  return (
    <>
      <PageHeader title="Scan" description="Point the camera at a Labo label, or type the code. Instruments, reagents, lots and samples all resolve." />
      <div className="grid max-w-3xl gap-6 md:grid-cols-[1fr_280px]">
        <Panel padded={false} className="overflow-hidden">
          <div className="relative grid aspect-[4/3] place-items-center bg-ink">
            {camera ? (
              <Scanner onScan={(r) => r[0]?.rawValue && go(r[0].rawValue)} onError={() => setErr('Camera not available — allow access, or type the code.')} formats={['qr_code']} styles={{ container: { width: '100%', height: '100%' } }} components={{ finder: false }} />
            ) : (
              <div className="grid place-items-center gap-3 text-paper/70">
                <CameraSlash className="size-8" />
                <span className="text-[13px]">Camera is off</span>
              </div>
            )}
            {/* Viewfinder corners */}
            <div className="pointer-events-none absolute inset-[18%] [&>span]:absolute [&>span]:size-7 [&>span]:border-accent">
              <span className="left-0 top-0 border-l-2 border-t-2" />
              <span className="right-0 top-0 border-r-2 border-t-2" />
              <span className="bottom-0 left-0 border-b-2 border-l-2" />
              <span className="bottom-0 right-0 border-b-2 border-r-2" />
            </div>
          </div>
          <div className="flex justify-center border-t border-line p-3">
            <Button onClick={() => setCamera((c) => !c)}>
              <Camera className="size-4" /> {camera ? 'Stop camera' : 'Start camera'}
            </Button>
          </div>
        </Panel>
        <div className="grid content-start gap-4">
          <Panel title="Type a code">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                go(code);
              }}
              className="grid gap-2"
            >
              <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="LB-EQ-0002" className="font-mono" autoFocus />
              <Button variant="primary" type="submit" loading={resolve.isPending} disabled={!code.trim()}>
                Open
              </Button>
              {err && <p className="text-[12.5px] text-danger">{err}</p>}
            </form>
          </Panel>
          <div className="grid gap-1.5 px-1 font-mono text-[12px] text-muted">
            {[
              ['LB-EQ-0001', 'instrument'],
              ['LB-IN-0001', 'reagent'],
              ['LB-2026-000001', 'sample'],
            ].map(([c, l]) => (
              <button key={c} onClick={() => go(c)} className="flex justify-between text-left hover:text-ink">
                <span>{c}</span>
                <span className="font-sans text-faint">{l}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
