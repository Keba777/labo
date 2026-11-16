'use client';
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, ComposedChart, Line, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from 'recharts';
import { format } from 'date-fns';
import { DownloadSimple } from '@phosphor-icons/react';
import { api, download } from '@/lib/api';
import { useSession } from '@/lib/session';
import { cn, num } from '@/lib/utils';
import { CATEGORY_LABEL } from '@/lib/labels';
import { PageHeader, Panel, Readout, Skeleton } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/form';

type Overview = {
  weeks: number;
  heatmap: { dow: number; hour: number; hours: number }[];
  topInstruments: { _id: string; name: string; category: string; hours: number; sessions: number }[];
  weekly: { week: string; hours: number; noShows: number }[];
  outcomes: Record<string, number>;
  noShowRate: number;
  inventoryValue: { category: string; value: number; items: number }[];
  incidents: { month: string; severity: string; n: number }[];
  members: number;
};

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const HOURS = Array.from({ length: 14 }, (_, i) => i + 7);
const tooltipStyle = { background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 6, fontSize: 12 };
const tick = { fontSize: 11, fill: 'var(--faint)' };

export default function ReportsPage() {
  const { lab } = useSession();
  const [weeks, setWeeks] = useState('8');
  const { data: r, isLoading } = useQuery({ queryKey: ['reports', lab?.id, weeks], queryFn: () => api<Overview>(`/reports/overview?weeks=${weeks}`) });

  const totalHours = r?.weekly.reduce((s, w) => s + w.hours, 0) ?? 0;
  const max = Math.max(...(r?.heatmap.map((h) => h.hours) ?? [1]), 1);
  const cell = (dow: number, hour: number) => r?.heatmap.find((h) => h.dow === dow && h.hour === hour)?.hours ?? 0;
  const invTotal = r?.inventoryValue.reduce((s, x) => s + x.value, 0) ?? 0;

  return (
    <>
      <PageHeader
        title="Reports"
        description={`How ${lab?.name ?? 'the lab'} actually uses its instruments, stock and time.`}
        actions={
          <Segmented
            value={weeks}
            onChange={setWeeks}
            options={[
              { value: '4', label: '4 weeks' },
              { value: '8', label: '8 weeks' },
              { value: '26', label: '6 months' },
            ]}
          />
        }
      />
      {isLoading || !r ? (
        <div className="grid gap-4">
          <Skeleton className="h-24" />
          <Skeleton className="h-72" />
        </div>
      ) : (
        <>
          <section className="mb-6 grid grid-cols-2 overflow-hidden rounded-lg border border-line bg-surface md:grid-cols-4 [&>*]:border-line max-md:[&>*:nth-child(-n+2)]:border-b md:[&>*:not(:last-child)]:border-r">
            <Readout label="Instrument hours" value={Math.round(totalHours)} unit="h" note={`over ${r.weeks} weeks`} />
            <Readout label="Sessions completed" value={r.outcomes.completed ?? 0} />
            <Readout label="No-show rate" value={r.noShowRate} unit="%" tone={r.noShowRate > 10 ? 'danger' : r.noShowRate > 5 ? 'warn' : 'ok'} note={`${r.outcomes.no_show ?? 0} missed sessions`} />
            <Readout label="Stock on hand" value={invTotal} unit="ETB" note={`${r.members} active members`} />
          </section>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-6 xl:grid-cols-[1.25fr_1fr]">
            <Panel title="When the lab is busy" action={<span className="text-[12px] text-muted">booked hours · local time</span>}>
              <div className="overflow-x-auto">
                <div className="grid min-w-[520px] gap-[3px]" style={{ gridTemplateColumns: `36px repeat(${HOURS.length}, 1fr)` }}>
                  <span />
                  {HOURS.map((h) => (
                    <span key={h} className="text-center font-mono text-[10px] text-faint">
                      {String(h).padStart(2, '0')}
                    </span>
                  ))}
                  {DAYS.map((d, di) => (
                    <div key={d} className="contents">
                      <span className="self-center text-[11.5px] text-muted">{d}</span>
                      {HOURS.map((h) => {
                        const v = cell(di + 1, h);
                        const t = v / max;
                        return (
                          <span
                            key={h}
                            title={`${d} ${String(h).padStart(2, '0')}:00 — ${v} h booked`}
                            className="aspect-square rounded-[3px]"
                            style={{ background: v ? `color-mix(in oklab, var(--accent) ${Math.round(12 + t * 88)}%, var(--surface-2))` : 'var(--surface-2)' }}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
              <div className="mt-3 flex items-center justify-end gap-1.5 text-[11px] text-faint">
                less
                {[0.12, 0.35, 0.6, 0.85, 1].map((t) => (
                  <span key={t} className="size-3 rounded-[2px]" style={{ background: `color-mix(in oklab, var(--accent) ${Math.round(t * 100)}%, var(--surface-2))` }} />
                ))}
                more
              </div>
            </Panel>

            <Panel title="Most used instruments">
              <ul className="grid gap-3">
                {r.topInstruments.map((t, i) => (
                  <li key={t._id} className="text-[13px]">
                    <div className="flex items-baseline gap-2">
                      <span className="w-4 font-mono text-[11px] text-faint">{i + 1}</span>
                      <span className="min-w-0 flex-1 truncate">{t.name}</span>
                      <span className="font-mono">{num(t.hours, 1)} h</span>
                      <span className="w-[72px] text-right font-mono text-[11.5px] text-faint">{t.sessions} sess.</span>
                    </div>
                    <div className="ml-6 mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2">
                      <div className={cn('h-full rounded-full', i === 0 ? 'bg-accent' : 'bg-ink')} style={{ width: `${(t.hours / r.topInstruments[0].hours) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
            </Panel>

            <Panel title="Weekly instrument hours" action={<span className="flex items-center gap-3 text-[12px] text-muted"><Key c="var(--ink)" l="hours" /><Key c="var(--danger)" l="no-shows" line /></span>}>
              <div className="h-56">
                <ResponsiveContainer>
                  <ComposedChart data={r.weekly} margin={{ top: 6, right: 0, left: -20, bottom: 0 }}>
                    <XAxis dataKey="week" tickFormatter={(v) => format(new Date(v), 'd MMM')} tick={tick} axisLine={false} tickLine={false} />
                    <YAxis yAxisId="h" tick={tick} axisLine={false} tickLine={false} />
                    <YAxis yAxisId="n" orientation="right" tick={tick} axisLine={false} tickLine={false} allowDecimals={false} width={24} />
                    <RTooltip cursor={{ fill: 'var(--surface-2)' }} contentStyle={tooltipStyle} labelFormatter={(v) => `Week of ${format(new Date(v), 'd MMM')}`} />
                    <Bar yAxisId="h" dataKey="hours" name="Hours" fill="var(--ink)" radius={[2, 2, 0, 0]} maxBarSize={28} />
                    <Line yAxisId="n" dataKey="noShows" name="No-shows" stroke="var(--danger)" strokeWidth={1.75} dot={{ r: 2.5 }} />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel title="Stock value by category">
              <div className="h-56">
                <ResponsiveContainer>
                  <BarChart data={r.inventoryValue.map((x) => ({ ...x, label: CATEGORY_LABEL[x.category] ?? x.category }))} layout="vertical" margin={{ top: 0, right: 12, left: 8, bottom: 0 }}>
                    <XAxis type="number" tick={tick} axisLine={false} tickLine={false} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                    <YAxis type="category" dataKey="label" tick={{ ...tick, fill: 'var(--ink-2)' }} axisLine={false} tickLine={false} width={84} />
                    <RTooltip cursor={{ fill: 'var(--surface-2)' }} contentStyle={tooltipStyle} formatter={(v) => [`${num(Number(v))} ETB`, 'Value']} />
                    <Bar dataKey="value" fill="var(--accent)" radius={[0, 2, 2, 0]} maxBarSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </div>

          <Panel title="Exports" className="mt-6">
            <p className="mb-4 text-[13px] text-muted">CSV files open in Excel and LibreOffice. Cell values are escaped against formula injection.</p>
            <div className="flex flex-wrap gap-2">
              {[
                ['bookings', 'Bookings'],
                ['inventory', 'Inventory lots'],
                ['samples', 'Samples'],
              ].map(([k, l]) => (
                <Button key={k} onClick={() => download(`/reports/export/${k}.csv`, `labo-${k}.csv`)}>
                  <DownloadSimple className="size-4" /> {l}
                </Button>
              ))}
            </div>
          </Panel>
        </>
      )}
    </>
  );
}

function Key({ c, l, line }: { c: string; l: string; line?: boolean }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={line ? 'h-0.5 w-3' : 'size-2.5 rounded-[2px]'} style={{ background: c }} />
      {l}
    </span>
  );
}
