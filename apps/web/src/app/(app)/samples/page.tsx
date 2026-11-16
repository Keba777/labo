'use client';
import { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { FileArrowUp, MagnifyingGlass, Plus } from '@phosphor-icons/react';
import { ApiError, api, post } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { Location, Project, Sample } from '@/lib/types';
import { cn, fmtDate } from '@/lib/utils';
import { Empty, PageHeader, Panel, SkeletonRows } from '@/components/ui/misc';
import { Button } from '@/components/ui/button';
import { Field, Input, Segmented, Select, Textarea } from '@/components/ui/form';
import { Specimen, StatusBadge } from '@/components/ui/badge';
import { Drawer, Modal } from '@/components/ui/overlay';

export default function SamplesPage() {
  const { lab, can } = useSession();
  const router = useRouter();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('active');
  const [type, setType] = useState('');
  const [mine, setMine] = useState(false);
  const [register, setRegister] = useState(false);
  const [importing, setImporting] = useState(false);

  const qs = new URLSearchParams();
  if (status === 'all') qs.set('status', 'all');
  else if (status !== 'active') qs.set('status', status);
  if (type) qs.set('type', type);
  if (mine) qs.set('mine', '1');
  const { data, isLoading } = useQuery({ queryKey: ['samples', lab?.id, qs.toString()], queryFn: () => api<{ items: Sample[]; types: string[] }>(`/samples?${qs}`) });

  const items = useMemo(() => {
    const s = q.toLowerCase();
    return (data?.items ?? []).filter((x) => !s || [x.code, x.name, x.type, x.source, ...(x.tags ?? [])].some((v) => v?.toLowerCase().includes(s)));
  }, [data, q]);

  return (
    <>
      <PageHeader
        title="Samples"
        description="Every tube has a code, a place and a chain of custody. Scan a label or search by code."
        actions={
          can('sample:write') && (
            <>
              <Button onClick={() => setImporting(true)}>
                <FileArrowUp className="size-4" /> Import CSV
              </Button>
              <Button variant="primary" onClick={() => setRegister(true)}>
                <Plus className="size-4" /> Register sample
              </Button>
            </>
          )
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="relative w-full max-w-[320px]">
          <MagnifyingGlass className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Code, name, source, tag…" className="pl-8" />
        </div>
        <Segmented
          value={status}
          onChange={setStatus}
          options={[
            { value: 'active', label: 'In storage' },
            { value: 'in_use', label: 'Checked out' },
            { value: 'depleted', label: 'Depleted' },
            { value: 'all', label: 'All' },
          ]}
        />
        <Select value={type} onChange={(e) => setType(e.target.value)} className="w-[170px]">
          <option value="">All types</option>
          {data?.types.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </Select>
        <label className="flex items-center gap-2 text-[13px] text-ink-2">
          <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} className="accent-[var(--ink)]" /> Mine only
        </label>
        <span className="ml-auto font-mono text-[12.5px] text-muted">{items.length} samples</span>
      </div>

      {isLoading ? (
        <Panel padded={false}>
          <SkeletonRows rows={10} />
        </Panel>
      ) : !items.length ? (
        <Empty art="box" title="No samples found" />
      ) : (
        <div className="overflow-x-auto rounded-lg border border-line bg-surface">
          <table className="w-full min-w-[900px] text-[13px]">
            <thead>
              <tr className="border-b border-line text-left text-[11.5px] uppercase tracking-[0.06em] text-faint">
                <th className="px-4 py-2.5 font-medium">Code</th>
                <th className="px-4 py-2.5 font-medium">Sample</th>
                <th className="px-4 py-2.5 font-medium">Location</th>
                <th className="px-4 py-2.5 text-right font-medium">Volume</th>
                <th className="px-4 py-2.5 font-medium">Project</th>
                <th className="px-4 py-2.5 font-medium">Collected</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {items.map((s) => (
                <tr key={s._id} onClick={() => router.push(`/samples/${s._id}`)} className="cursor-pointer border-b border-line last:border-0 hover:bg-surface-2/60">
                  <td className="px-4 py-2.5">
                    <Link href={`/samples/${s._id}`} onClick={(e) => e.stopPropagation()}>
                      <Specimen>{s.code}</Specimen>
                    </Link>
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="font-medium">{s.type}</div>
                    <div className="max-w-[260px] truncate text-[12px] text-muted">{s.name || s.source || '—'}</div>
                  </td>
                  <td className="px-4 py-2.5 text-[12.5px]">
                    {s.box ? (
                      <Link href={`/storage?box=${s.box._id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">
                        <span className="text-ink-2">{s.box.name}</span> <span className="font-mono text-ink">{s.position}</span>
                      </Link>
                    ) : (
                      <span className="text-faint">Unplaced</span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono">{s.volume != null ? `${s.volume} ${s.unit}` : '—'}</td>
                  <td className="px-4 py-2.5 font-mono text-[12px] text-ink-2">{s.project?.code ?? '—'}</td>
                  <td className="px-4 py-2.5 text-[12.5px] text-ink-2">{fmtDate(s.collectedAt ?? s.createdAt)}</td>
                  <td className="px-4 py-2.5">
                    <StatusBadge status={s.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <RegisterSample open={register} onOpenChange={setRegister} types={data?.types ?? []} />
      <ImportCsv open={importing} onOpenChange={setImporting} />
    </>
  );
}

function useBoxesAndProjects(enabled: boolean) {
  const { me } = useSession();
  const { data: locs } = useQuery({ queryKey: ['locations'], queryFn: () => api<{ items: Location[] }>('/locations'), enabled });
  const { data: projects } = useQuery({ queryKey: ['projects'], queryFn: () => api<{ items: Project[] }>('/projects'), enabled });
  const boxes = locs?.items.filter((l) => l.type === 'box') ?? [];
  const myProjects = projects?.items.filter((p) => p.status !== 'completed' && p.members.some((m) => m._id === me?.user.id)) ?? [];
  return { boxes, projects: myProjects };
}

function RegisterSample({ open, onOpenChange, types }: { open: boolean; onOpenChange: (v: boolean) => void; types: string[] }) {
  const qc = useQueryClient();
  const router = useRouter();
  const { boxes, projects } = useBoxesAndProjects(open);
  const blank = { type: '', name: '', source: '', volume: '', unit: 'µL', collectedAt: new Date().toISOString().slice(0, 10), box: '', project: '', notes: '', tags: '' };
  const [f, setF] = useState(blank);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useMutation({
    meta: { silent: true },
    mutationFn: () =>
      post<Sample>('/samples', {
        type: f.type,
        name: f.name || undefined,
        source: f.source || undefined,
        volume: f.volume ? Number(f.volume) : undefined,
        unit: f.unit,
        collectedAt: f.collectedAt || undefined,
        box: f.box || undefined,
        project: f.project || undefined,
        notes: f.notes || undefined,
        tags: f.tags ? f.tags.split(',').map((t) => t.trim()).filter(Boolean) : undefined,
      }),
    onSuccess: (s) => {
      toast.success(`Registered ${s.code}`, { description: f.box ? 'Placed in the first free cell.' : undefined });
      qc.invalidateQueries({ queryKey: ['samples'] });
      qc.invalidateQueries({ queryKey: ['box'] });
      onOpenChange(false);
      setF(blank);
      router.push(`/samples/${s._id}`);
    },
    onError: (e) => e instanceof ApiError && setErrors({ ...e.fields, _: e.message }),
  });
  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      title="Register sample"
      subtitle="A unique code is issued and the first custody entry is written."
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" loading={save.isPending} disabled={f.type.length < 2} onClick={() => save.mutate()}>
            Register
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Field label="Sample type" error={errors.type}>
          <Input list="sample-types" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })} placeholder="Plasmid DNA, Serum, Leaf tissue…" />
          <datalist id="sample-types">
            {types.map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
        </Field>
        <Field label="Name / description">
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </Field>
        <Field label="Source" hint="Patient ID, field site, strain…">
          <Input value={f.source} onChange={(e) => setF({ ...f, source: e.target.value })} />
        </Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Volume">
            <Input type="number" value={f.volume} onChange={(e) => setF({ ...f, volume: e.target.value })} />
          </Field>
          <Field label="Unit">
            <Select value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })}>
              {['µL', 'mL', 'mg', 'g', 'cells', 'pcs'].map((u) => (
                <option key={u}>{u}</option>
              ))}
            </Select>
          </Field>
          <Field label="Collected">
            <Input type="date" value={f.collectedAt} onChange={(e) => setF({ ...f, collectedAt: e.target.value })} />
          </Field>
        </div>
        <Field label="Store in box" hint="Goes to the first free cell — move it on the Storage page.">
          <Select value={f.box} onChange={(e) => setF({ ...f, box: e.target.value })}>
            <option value="">Don't place yet</option>
            {boxes.map((b) => (
              <option key={b._id} value={b._id}>
                {b.path} ({b.used ?? 0}/{(b.grid?.rows ?? 9) * (b.grid?.cols ?? 9)})
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Project">
          <Select value={f.project} onChange={(e) => setF({ ...f, project: e.target.value })}>
            <option value="">None</option>
            {projects.map((p) => (
              <option key={p._id} value={p._id}>
                {p.code} · {p.name}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Tags" hint="Comma separated">
          <Input value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} />
        </Field>
        <Field label="Notes">
          <Textarea rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        </Field>
        {errors._ && <p className="text-[13px] text-danger">{errors._}</p>}
      </div>
    </Drawer>
  );
}

const TEMPLATE = 'type,name,source,volume,unit,collected_at,tags\nSerum,Patient 014 baseline,AHRI-C-014,500,µL,2026-11-12,cohort-a;baseline\n';

function ImportCsv({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const { boxes, projects } = useBoxesAndProjects(open);
  const [csv, setCsv] = useState('');
  const [box, setBox] = useState('');
  const [project, setProject] = useState('');
  const [problems, setProblems] = useState<{ line: number; message: string }[]>([]);
  const [err, setErr] = useState('');
  const rows = csv.trim() ? csv.trim().split(/\r?\n/).length - 1 : 0;
  const save = useMutation({
    meta: { silent: true },
    mutationFn: () => post<{ count: number }>('/samples/import', { csv, box: box || undefined, project: project || undefined }),
    onSuccess: (r) => {
      toast.success(`Imported ${r.count} samples`);
      qc.invalidateQueries({ queryKey: ['samples'] });
      qc.invalidateQueries({ queryKey: ['box'] });
      qc.invalidateQueries({ queryKey: ['locations'] });
      onOpenChange(false);
      setCsv('');
      setProblems([]);
      setErr('');
    },
    onError: (e) => {
      if (!(e instanceof ApiError)) return;
      setErr(e.message);
      setProblems(Array.isArray(e.details) ? (e.details as { line: number; message: string }[]) : []);
    },
  });
  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      width="max-w-[620px]"
      title="Import samples from CSV"
      description="The whole file is validated first. If any row is wrong, nothing is imported."
      footer={
        <>
          <Button
            variant="ghost"
            onClick={() => {
              const a = document.createElement('a');
              a.href = URL.createObjectURL(new Blob([TEMPLATE], { type: 'text/csv' }));
              a.download = 'labo-samples-template.csv';
              a.click();
            }}
          >
            Download template
          </Button>
          <Button variant="primary" loading={save.isPending} disabled={rows < 1} onClick={() => save.mutate()}>
            Import {rows > 0 && `${rows} rows`}
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <label className="flex cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-line-2 bg-surface-2/50 px-4 py-5 text-[13px] text-muted hover:border-faint">
          <FileArrowUp className="size-4" /> Choose a .csv file, or paste below
          <input
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (file) setCsv(await file.text());
            }}
          />
        </label>
        <Textarea rows={6} value={csv} onChange={(e) => setCsv(e.target.value)} className="font-mono text-[12px]" placeholder={TEMPLATE} />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Place into box">
            <Select value={box} onChange={(e) => setBox(e.target.value)}>
              <option value="">Don't place</option>
              {boxes.map((b) => (
                <option key={b._id} value={b._id}>
                  {b.name} ({(b.grid?.rows ?? 9) * (b.grid?.cols ?? 9) - (b.used ?? 0)} free)
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Project">
            <Select value={project} onChange={(e) => setProject(e.target.value)}>
              <option value="">None</option>
              {projects.map((p) => (
                <option key={p._id} value={p._id}>
                  {p.code}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {err && (
          <div className={cn('rounded-md border border-danger/25 bg-danger-soft px-3 py-2.5 text-[12.5px] text-danger')}>
            <b className="font-medium">{err}</b>
            {!!problems.length && (
              <ul className="mt-1.5 grid gap-0.5 font-mono text-[11.5px]">
                {problems.map((p, i) => (
                  <li key={i}>
                    line {p.line}: {p.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
