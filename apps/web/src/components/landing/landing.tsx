'use client';
import { useLayoutEffect, useRef } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { ArrowRight, ArrowUpRight } from '@phosphor-icons/react';
import { Logo, LogoMark } from '@/components/brand/logo';
import { Hazard } from '@/components/ui/hazard';
import { BoxGrid, type GridSample } from '@/components/samples/box-grid';
import { TipProvider } from '@/components/ui/overlay';
import { cn } from '@/lib/utils';

/* ───────────────────────── Demo data for the product fragments ───────────────────────── */

const TYPES = ['Genomic DNA', 'Plasmid DNA', 'Serum'];
const DEMO_SAMPLES: GridSample[] = (() => {
  const out: GridSample[] = [];
  let n = 1;
  // A believable, slightly irregular fill pattern.
  const skip = new Set(['0:1', '1:8', '2:4', '3:7', '4:2', '4:3', '5:8', '6:0']);
  for (let r = 0; r < 7; r++)
    for (let c = 0; c < 9; c++) {
      if (skip.has(`${r}:${c}`)) continue;
      if (r === 6 && c > 4) continue;
      out.push({ _id: `d${n}`, code: `LB-2026-${String(n).padStart(6, '0')}`, type: TYPES[r < 4 ? 0 : r < 6 ? 1 : 2], status: 'stored', row: r, col: c });
      n++;
    }
  return out;
})();

const ROWS = [
  { name: 'Nikon Eclipse Ti2-E', tag: 'LB-EQ-0001', blocks: [{ s: 0.5, w: 2, who: 'Meron', kind: 'done' }, { s: 4, w: 1.5, who: 'Yonas', kind: 'live' }, { s: 7.5, w: 2, who: 'Liya', kind: 'booked' }] },
  { name: 'Bio-Rad CFX96 Touch', tag: 'LB-EQ-0002', blocks: [{ s: 1.5, w: 2.5, who: 'Dawit', kind: 'done' }, { s: 6, w: 1.25, who: 'You', kind: 'mine' }, { s: 8.5, w: 1.5, who: 'Pending', kind: 'pending' }] },
  { name: 'Labconco Class II BSC', tag: 'LB-EQ-0006', blocks: [{ s: 0, w: 3, who: 'Bethlehem', kind: 'done' }, { s: 3.5, w: 2, who: 'Bethlehem', kind: 'live' }] },
  { name: 'Beckman Optima XPN-100', tag: 'LB-EQ-0009', blocks: [], down: true },
];

const CHAIN = [
  { seq: 2741, what: 'booking.create', who: 'Liya T.', hash: '9f2c41e0', prev: '4b7a90d2' },
  { seq: 2742, what: 'inventory.consume', who: 'Dawit H.', hash: 'c08e5b13', prev: '9f2c41e0' },
  { seq: 2743, what: 'sample.move', who: 'Meron A.', hash: '71d3aa6f', prev: 'c08e5b13' },
  { seq: 2744, what: 'certification.grant', who: 'Yonas G.', hash: 'e5b2079c', prev: '71d3aa6f' },
];

/* ───────────────────────── Page ───────────────────────── */

export function Landing() {
  const root = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) return;
    gsap.registerPlugin(ScrollTrigger);

    const lenis = new Lenis({ lerp: 0.11 });
    lenis.on('scroll', ScrollTrigger.update);
    const raf = (t: number) => lenis.raf(t * 1000);
    gsap.ticker.add(raf);
    gsap.ticker.lagSmoothing(0);

    const ctx = gsap.context(() => {
      // Hero: words rise out of a clip, then the rest settles in.
      gsap.from('[data-word]', { yPercent: 110, duration: 1.1, ease: 'expo.out', stagger: 0.045, delay: 0.1 });
      gsap.from('[data-hero-fade]', { opacity: 0, y: 16, duration: 0.9, ease: 'power3.out', stagger: 0.08, delay: 0.55 });
      gsap.from('[data-hero-photo]', { clipPath: 'inset(12% 8% 12% 8% round 6px)', scale: 1.08, duration: 1.6, ease: 'expo.out', delay: 0.2 });
      gsap.to('[data-hero-photo] img', { yPercent: 12, ease: 'none', scrollTrigger: { trigger: '[data-hero]', start: 'top top', end: 'bottom top', scrub: true } });

      // Generic reveal for section copy.
      gsap.utils.toArray<HTMLElement>('[data-reveal]').forEach((el) => {
        gsap.from(el, { opacity: 0, y: 28, duration: 1, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 85%' } });
      });

      // Timeline fragment: bars grow from their start like ink on a chart recorder.
      gsap.from('[data-bar]', { scaleX: 0, transformOrigin: 'left center', duration: 0.9, ease: 'power3.out', stagger: 0.06, scrollTrigger: { trigger: '[data-timeline]', start: 'top 75%' } });
      gsap.fromTo('[data-now]', { left: '20%' }, { left: '52%', ease: 'none', scrollTrigger: { trigger: '[data-timeline]', start: 'top 80%', end: 'bottom 30%', scrub: true } });

      // Freezer box: tubes drop in, row by row.
      gsap.from('[data-box] [data-cell] > *', { scale: 0, opacity: 0, duration: 0.5, ease: 'back.out(2)', stagger: { each: 0.012, from: 'start' }, scrollTrigger: { trigger: '[data-box]', start: 'top 75%' } });

      // Ledger lines tick in.
      gsap.from('[data-ledger] li', { opacity: 0, x: -12, duration: 0.6, ease: 'power2.out', stagger: 0.08, scrollTrigger: { trigger: '[data-ledger]', start: 'top 80%' } });

      // Hash chain: links draw as you scroll through it.
      gsap.from('[data-link]', { scaleY: 0, transformOrigin: 'top', ease: 'none', stagger: 0.25, scrollTrigger: { trigger: '[data-chain]', start: 'top 70%', end: 'bottom 55%', scrub: true } });
      gsap.from('[data-chain] [data-entry]', { opacity: 0.15, ease: 'none', stagger: 0.25, scrollTrigger: { trigger: '[data-chain]', start: 'top 70%', end: 'bottom 55%', scrub: true } });

      // Photo band parallax.
      gsap.fromTo('[data-band] img', { yPercent: -10 }, { yPercent: 10, ease: 'none', scrollTrigger: { trigger: '[data-band]', start: 'top bottom', end: 'bottom top', scrub: true } });

      // Big statement: characters warm from faint to ink as you read.
      gsap.fromTo('[data-statement] span', { opacity: 0.16 }, { opacity: 1, stagger: 0.04, ease: 'none', scrollTrigger: { trigger: '[data-statement]', start: 'top 75%', end: 'bottom 45%', scrub: true } });
    }, root);

    return () => {
      ctx.revert();
      gsap.ticker.remove(raf);
      lenis.destroy();
    };
  }, []);

  const headline = ['Every', 'instrument,', 'reagent', 'and', 'sample —'];
  const statement = 'No double bookings. No untrained hands on the confocal. No mystery tubes in the −80. No edits nobody can explain.';

  return (
    <TipProvider>
      <div ref={root} className="min-h-screen overflow-x-clip bg-paper text-ink">
        {/* ── Nav ── */}
        <header className="fixed inset-x-0 top-0 z-40 border-b border-line/70 bg-paper/80 backdrop-blur-md">
          <div className="mx-auto flex h-16 max-w-[1240px] items-center gap-8 px-5 md:px-8">
            <Link href="/" aria-label="Labo home">
              <Logo />
            </Link>
            <nav className="hidden items-center gap-6 text-[13.5px] text-ink-2 md:flex">
              <a href="#bookings" className="hover:text-ink">Bookings</a>
              <a href="#samples" className="hover:text-ink">Samples</a>
              <a href="#inventory" className="hover:text-ink">Inventory</a>
              <a href="#audit" className="hover:text-ink">Audit</a>
              <a href="#roles" className="hover:text-ink">Who it&apos;s for</a>
            </nav>
            <div className="ml-auto flex items-center gap-2">
              <Link href="/login" className="hidden h-9 items-center px-3 text-[13.5px] text-ink-2 hover:text-ink sm:flex">
                Sign in
              </Link>
              <Link href="/login" className="group flex h-9 items-center gap-1.5 rounded-md bg-ink px-3.5 text-[13.5px] font-medium text-paper hover:bg-ink/90">
                Open the demo <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
              </Link>
            </div>
          </div>
        </header>

        {/* ── Hero ── */}
        <section data-hero className="mx-auto grid max-w-[1240px] gap-10 px-5 pb-20 pt-32 md:px-8 lg:grid-cols-[1.08fr_1fr] lg:gap-14 lg:pt-40">
          <div className="flex flex-col">
            <p data-hero-fade className="mb-7 flex items-center gap-2 font-mono text-[12px] uppercase tracking-[0.14em] text-muted">
              <span className="size-1.5 rounded-full bg-accent" /> Lab management system
            </p>
            <h1 className="font-serif text-[clamp(46px,7.2vw,96px)] leading-[0.94] tracking-[-0.025em]">
              {headline.map((w, i) => (
                <span key={i} className="inline-block overflow-hidden pb-[0.08em] align-bottom">
                  <span data-word className="inline-block pr-[0.22em]">
                    {w}
                  </span>
                </span>
              ))}
              <span className="inline-block overflow-hidden pb-[0.08em] align-bottom">
                <span data-word className="inline-block italic text-accent">
                  accounted for.
                </span>
              </span>
            </h1>
            <p data-hero-fade className="mt-8 max-w-[520px] text-[17px] leading-relaxed text-ink-2">
              Labo is where a research lab books its instruments, tracks every bottle of reagent and knows exactly which tube sits in which freezer cell — with a tamper-evident record of who did what.
            </p>
            <div data-hero-fade className="mt-9 flex flex-wrap items-center gap-3">
              <Link href="/login" className="group flex h-11 items-center gap-2 rounded-md bg-ink px-5 text-[14.5px] font-medium text-paper hover:bg-ink/90">
                Explore the live demo <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" />
              </Link>
              <a href="#bookings" className="flex h-11 items-center px-3 text-[14.5px] text-ink-2 underline decoration-line-2 underline-offset-[6px] hover:text-ink">
                See how it works
              </a>
            </div>
            <dl data-hero-fade className="mt-auto grid grid-cols-3 gap-6 border-t border-line pt-6 font-mono max-lg:mt-12">
              {[
                ['0', 'double bookings', 'guarded by a transaction'],
                ['6', 'roles', 'permission-scoped per lab'],
                ['SHA-256', 'audit chain', 'verifiable end to end'],
              ].map(([v, l, n]) => (
                <div key={l}>
                  <dt className="text-[24px] leading-none tracking-tight">{v}</dt>
                  <dd className="mt-2 font-sans text-[12.5px] leading-snug text-muted">
                    <span className="text-ink-2">{l}</span>
                    <br />
                    {n}
                  </dd>
                </div>
              ))}
            </dl>
          </div>

          <figure className="relative">
            <div data-hero-photo className="relative aspect-[4/5] overflow-hidden rounded-md bg-ink">
              <Image src="/images/hero-microscopy.jpg" alt="A researcher at an inverted microscope" fill priority sizes="(min-width: 1024px) 560px, 100vw" className="scale-110 object-cover" />
            </div>
            <figcaption data-hero-fade className="mt-3 flex items-baseline justify-between gap-4 text-[12px] text-muted">
              <span>
                <span className="font-mono text-ink-2">Fig. 1</span> — A researcher at the inverted microscope — booked through Labo.
              </span>
              <span className="shrink-0 font-mono">NCI / Unsplash</span>
            </figcaption>
            {/* Floating live session card */}
            <div data-hero-fade className="absolute -left-6 bottom-20 hidden w-[270px] rounded-lg border border-line bg-surface p-4 shadow-[0_24px_48px_-24px_rgba(20,21,26,0.35)] md:block">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[11px] text-faint">LB-EQ-0001</span>
                <span className="flex items-center gap-1.5 text-[10.5px] font-medium uppercase tracking-wider text-accent">
                  <span className="size-1.5 animate-[pulse-dot_1.6s_ease-in-out_infinite] rounded-full bg-accent" /> Running
                </span>
              </div>
              <div className="mt-2 text-[14px] font-semibold">Nikon Eclipse Ti2-E</div>
              <div className="mt-3 flex justify-between text-[12px]">
                <span>Meron Alemu</span>
                <span className="font-mono text-muted">42 min left</span>
              </div>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-surface-2">
                <div className="h-full w-[64%] rounded-full bg-accent" />
              </div>
            </div>
          </figure>
        </section>

        {/* ── Statement ── */}
        <section className="border-y border-line bg-surface">
          <p data-statement className="mx-auto max-w-[1100px] px-5 py-24 font-serif text-[clamp(30px,4.4vw,58px)] leading-[1.1] tracking-[-0.015em] md:px-8 md:py-32">
            {statement.split(' ').map((w, i) => (
              <span key={i}>{w} </span>
            ))}
          </p>
        </section>

        {/* ── 01 Bookings ── */}
        <Chapter
          id="bookings"
          n="01"
          kicker="Instrument booking"
          title={<>Drag to book. The rules do the arguing.</>}
          body="A resource timeline for every instrument in the lab. Session limits, buffers, opening hours, approvals and training are checked on the server — and two people clicking the same slot at the same millisecond get exactly one booking."
          points={['Recurring weekly sessions', 'Check-in, or the slot is released to the next person', 'Approvals queue with keyboard triage', 'Reminders by email 30 minutes before']}
        >
          <div data-timeline className="relative overflow-hidden rounded-lg border border-line bg-surface">
            <div className="grid grid-cols-[170px_1fr] border-b border-line text-[10.5px] uppercase tracking-[0.1em] text-faint">
              <div className="px-4 py-2.5">Instrument</div>
              <div className="relative">
                <div className="grid h-full grid-cols-10">
                  {['08', '09', '10', '11', '12', '13', '14', '15', '16', '17'].map((h) => (
                    <span key={h} className="border-l border-line px-1.5 py-2.5 font-mono normal-case tracking-normal">
                      {h}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            {ROWS.map((r) => (
              <div key={r.tag} className="grid grid-cols-[170px_1fr] border-b border-line last:border-0">
                <div className="px-4 py-3">
                  <div className="truncate text-[12.5px] font-medium">{r.name}</div>
                  <div className="font-mono text-[10.5px] text-faint">{r.tag}</div>
                </div>
                <div className={cn('relative', r.down && 'bg-[repeating-linear-gradient(135deg,transparent_0_7px,var(--surface-2)_7px_14px)]')}>
                  <div className="absolute inset-0 grid grid-cols-10">
                    {Array.from({ length: 10 }).map((_, i) => (
                      <span key={i} className="border-l border-line/70" />
                    ))}
                  </div>
                  {r.blocks.map((b, i) => (
                    <div
                      key={i}
                      data-bar
                      className={cn(
                        'absolute inset-y-2 overflow-hidden rounded-[4px] border px-2 py-1 text-[11px] font-medium leading-tight',
                        b.kind === 'done' && 'border-line bg-surface-2/70 text-muted',
                        b.kind === 'booked' && 'border-line-2 bg-surface text-ink-2',
                        b.kind === 'mine' && 'border-ink bg-ink text-paper',
                        b.kind === 'live' && 'border-accent bg-accent text-white',
                        b.kind === 'pending' && 'border-dashed border-warn/60 bg-warn-soft text-warn',
                      )}
                      style={{ left: `${b.s * 10}%`, width: `${b.w * 10}%` }}
                    >
                      {b.who}
                    </div>
                  ))}
                  {r.down && <span className="absolute inset-0 grid place-items-center font-mono text-[11px] text-warn">MT-0002 · under maintenance</span>}
                </div>
              </div>
            ))}
            <div className="pointer-events-none absolute inset-y-0 left-[170px] right-0">
              <span data-now className="absolute inset-y-0 w-px bg-accent" style={{ left: '20%' }}>
                <span className="absolute -left-[3px] top-0 size-[7px] rounded-full bg-accent" />
              </span>
            </div>
          </div>
          <p className="mt-3 text-[12px] text-muted">Grey: completed · orange: running now · black: yours · dashed: waiting for approval</p>
        </Chapter>

        {/* ── Photo band ── */}
        <section data-band className="relative h-[62vh] min-h-[380px] overflow-hidden bg-ink">
          <Image src="/images/bench.jpg" alt="A researcher working at a laboratory bench" fill sizes="100vw" className="scale-[1.25] object-cover opacity-90" />
          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/60 to-transparent">
            <div className="mx-auto flex max-w-[1240px] items-end justify-between gap-6 px-5 pb-8 pt-24 text-white md:px-8">
              <p className="max-w-[560px] font-serif text-[clamp(24px,3vw,38px)] leading-[1.1]">“The machine was free on paper, but someone&apos;s plate was already in it.”</p>
              <span className="hidden shrink-0 font-mono text-[12px] text-white/70 md:block">— every lab, eventually</span>
            </div>
          </div>
        </section>

        {/* ── 02 Samples ── */}
        <Chapter
          id="samples"
          n="02"
          kicker="Samples & storage"
          title={<>Know which tube is in which cell. In which box. In which freezer.</>}
          body="Rooms, freezers, racks and boxes form one tree. Each sample gets a printable QR code, a position, aliquot lineage and a chain of custody that records every move, check-out and disposal — with the person and the reason."
          points={['Drag tubes between cells; the database refuses two in one', 'Bulk import from CSV, validated before anything is written', 'Aliquot into child tubes with automatic placement', 'Scan a label from a phone to open the record']}
          flip
        >
          <div data-box className="flex flex-col items-center gap-4 rounded-lg border border-line bg-surface p-6">
            <div className="flex w-full items-baseline justify-between">
              <div>
                <div className="text-[11.5px] text-muted">−80 °C Freezer A / Rack 1</div>
                <div className="font-serif text-[22px] leading-tight">Box 01 · Genomic DNA</div>
              </div>
              <span className="font-mono text-[12px] text-muted">{DEMO_SAMPLES.length}/81</span>
            </div>
            <div className="max-w-full overflow-x-auto">
              <BoxGrid rows={9} cols={9} samples={DEMO_SAMPLES} types={TYPES} highlight="d23" />
            </div>
          </div>
        </Chapter>

        {/* ── 03 Inventory ── */}
        <Chapter
          id="inventory"
          n="03"
          kicker="Chemicals & reagents"
          title={<>Stock you can trust, because nobody types it in.</>}
          body="Quantities are never edited — they are the sum of an append-only ledger of receipts, usage, adjustments and disposals, each tied to a lot, a person and a project. GHS hazards, expiry and storage-compatibility warnings come with it."
          points={['Low-stock and expiry alerts', 'Reagent cost charged to the project that used it', 'Warns when acids are stored with bases, oxidisers with flammables', 'CSV export for the finance office']}
        >
          <div className="grid gap-4 rounded-lg border border-line bg-surface p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="font-mono text-[11px] text-faint">LB-IN-0001 · CAS 64-17-5</div>
                <div className="mt-1 text-[17px] font-semibold">Ethanol, absolute (≥99.8 %)</div>
              </div>
              <div className="flex gap-1.5">
                <Hazard code="GHS02" size={34} />
                <Hazard code="GHS07" size={34} />
              </div>
            </div>
            <ol data-ledger className="divide-y divide-line rounded-md border border-line font-mono text-[12px]">
              {[
                ['+5 000 mL', 'receive', 'Meron A.', 'lot 2026-0412', '8 500'],
                ['−250 mL', 'consume', 'Dawit H.', 'PRJ-002', '8 250'],
                ['−120 mL', 'consume', 'Liya T.', 'PRJ-004', '8 130'],
                ['−30 mL', 'adjust', 'Meron A.', 'monthly count', '8 100'],
              ].map(([q, t, who, ref, bal]) => (
                <li key={t + who + q} className="grid grid-cols-[86px_70px_1fr_64px] items-center gap-3 px-3 py-2">
                  <span className={q.startsWith('+') ? 'text-ok' : 'text-ink'}>{q}</span>
                  <span className="text-muted">{t}</span>
                  <span className="truncate font-sans text-[12.5px] text-ink-2">
                    {who} <span className="text-faint">· {ref}</span>
                  </span>
                  <span className="text-right text-faint">→ {bal}</span>
                </li>
              ))}
            </ol>
            <div className="flex items-start gap-2.5 rounded-md border border-danger/25 bg-danger-soft px-3 py-2.5 text-[12.5px] text-danger">
              <span className="mt-[3px] size-2 shrink-0 rounded-full bg-danger" />
              <span>
                <b className="font-medium">Storage incompatibility.</b> Flammables cabinet F1 also holds Hydrogen peroxide 30 % (oxidiser).
              </span>
            </div>
          </div>
        </Chapter>

        {/* ── 04 Audit ── */}
        <Chapter
          id="audit"
          n="04"
          kicker="Audit trail"
          title={<>A history that can&apos;t be quietly rewritten.</>}
          body="Every create, change and approval is written to an append-only log. Each entry stores the SHA-256 of the one before it, so altering or deleting any row — even directly in the database — breaks the chain, and verification names the exact entry."
          points={['One click to verify thousands of entries', 'Before/after diff on every change', 'Read-only auditor role', 'Exportable for accreditation (ISO/IEC 17025)']}
          flip
        >
          <div data-chain className="grid gap-0 rounded-lg border border-line bg-surface p-6">
            {CHAIN.map((e, i) => (
              <div key={e.seq}>
                <div data-entry className="grid grid-cols-[52px_1fr_auto] items-center gap-3 rounded-md border border-line bg-paper/60 px-3 py-2.5">
                  <span className="font-mono text-[11.5px] text-faint">#{e.seq}</span>
                  <div className="min-w-0">
                    <div className="truncate font-mono text-[12px]">{e.what}</div>
                    <div className="text-[11.5px] text-muted">{e.who}</div>
                  </div>
                  <div className="text-right font-mono text-[11px] leading-tight">
                    <div className="text-faint">prev {e.prev}…</div>
                    <div className="text-ink">hash {e.hash}…</div>
                  </div>
                </div>
                {i < CHAIN.length - 1 && (
                  <div className="ml-[38px] h-6 w-px overflow-hidden bg-line">
                    <div data-link className="h-full w-full bg-accent" />
                  </div>
                )}
              </div>
            ))}
            <div className="mt-4 flex items-center gap-2 text-[12.5px] text-ok">
              <span className="grid size-5 place-items-center rounded-full bg-ok-soft">✓</span> Chain intact — 2,744 entries verified in 41 ms
            </div>
          </div>
        </Chapter>

        {/* ── Roles ── */}
        <section id="roles" className="border-t border-line">
          <div className="mx-auto max-w-[1240px] px-5 py-24 md:px-8 md:py-32">
            <div data-reveal className="mb-12 grid gap-6 md:grid-cols-[1fr_1.2fr] md:items-end">
              <h2 className="font-serif text-[clamp(34px,4.6vw,60px)] leading-[1] tracking-[-0.02em]">Six people use a lab. Labo gives each of them a different tool.</h2>
              <p className="text-[15.5px] leading-relaxed text-ink-2 md:pb-2">Permissions are scoped per lab, so a postdoc can manage one lab and be a researcher in another. Every screen and every API route checks them.</p>
            </div>
            <div data-reveal className="border-t border-ink">
              {[
                ['Student', 'Books the instruments they are trained on, checks in from a phone, logs reagent use.'],
                ['Researcher', 'Runs projects, registers and aliquots samples, sees what the project has cost so far.'],
                ['Technician', 'Works the maintenance board, receives stock, records calibrations, takes faulty kit offline.'],
                ['Lab manager', 'Approves bookings, certifies people on instruments, invites members, sets the booking policy.'],
                ['Auditor', 'Reads everything and changes nothing. Verifies the audit chain.'],
                ['Administrator', 'Runs multiple labs from one installation.'],
              ].map(([r, d], i) => (
                <div key={r} className="group grid gap-2 border-b border-line py-5 transition-colors hover:bg-surface md:grid-cols-[60px_220px_1fr] md:items-baseline md:gap-6 md:px-2">
                  <span className="font-mono text-[12px] text-faint">0{i + 1}</span>
                  <span className="font-serif text-[26px] leading-none">{r}</span>
                  <span className="text-[14.5px] text-ink-2">{d}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ── CTA ── */}
        <section className="relative overflow-hidden bg-ink text-paper">
          <Image src="/images/tubes.jpg" alt="" fill sizes="100vw" className="object-cover opacity-25 mix-blend-luminosity" />
          <div className="relative mx-auto grid max-w-[1240px] gap-10 px-5 py-28 md:grid-cols-[1.4fr_1fr] md:items-end md:px-8">
            <h2 data-reveal className="font-serif text-[clamp(40px,6vw,84px)] leading-[0.95] tracking-[-0.02em]">
              Walk through a working lab <span className="italic text-accent">right now.</span>
            </h2>
            <div data-reveal className="grid gap-4">
              <p className="text-[15px] leading-relaxed text-paper/75">The demo is seeded with two labs, seventeen real instruments, ten weeks of booking history and a −80 freezer full of samples. Pick a role and sign in with one click.</p>
              <Link href="/login" className="group flex h-12 w-fit items-center gap-2 rounded-md bg-accent px-6 text-[15px] font-medium text-white hover:bg-accent/90">
                Open the demo <ArrowUpRight className="size-4 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
              </Link>
            </div>
          </div>
        </section>

        <footer className="border-t border-line">
          <div className="mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-8 gap-y-3 px-5 py-8 text-[12.5px] text-muted md:px-8">
            <span className="flex items-center gap-2 text-ink">
              <LogoMark className="size-5" /> Labo
            </span>
            <span>Final-year project · Next.js, Express, MongoDB, Redis</span>
            <span className="md:ml-auto">Built in Addis Ababa</span>
          </div>
        </footer>
      </div>
    </TipProvider>
  );
}

function Chapter({ id, n, kicker, title, body, points, children, flip }: { id: string; n: string; kicker: string; title: React.ReactNode; body: string; points: string[]; children: React.ReactNode; flip?: boolean }) {
  return (
    <section id={id} className="scroll-mt-20 border-t border-line first-of-type:border-0">
      <div className={cn('mx-auto grid max-w-[1240px] items-center gap-12 px-5 py-24 md:px-8 md:py-32 lg:grid-cols-2 lg:gap-20')}>
        <div data-reveal className={cn(flip && 'lg:order-2')}>
          <div className="mb-6 flex items-baseline gap-3 font-mono text-[12px] uppercase tracking-[0.14em] text-muted">
            <span className="text-accent">{n}</span>
            <span className="h-px w-8 bg-line-2" />
            {kicker}
          </div>
          <h2 className="font-serif text-[clamp(34px,4.2vw,56px)] leading-[1] tracking-[-0.02em]">{title}</h2>
          <p className="mt-6 max-w-[520px] text-[16px] leading-relaxed text-ink-2">{body}</p>
          <ul className="mt-8 grid gap-2.5 border-t border-line pt-6">
            {points.map((p) => (
              <li key={p} className="flex gap-3 text-[14px] text-ink-2">
                <span className="mt-[9px] h-px w-3 shrink-0 bg-ink" />
                {p}
              </li>
            ))}
          </ul>
        </div>
        <div data-reveal className={cn('min-w-0', flip && 'lg:order-1')}>
          {children}
        </div>
      </div>
    </section>
  );
}
