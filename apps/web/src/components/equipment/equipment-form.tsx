'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ApiError, api, patch, post } from '@/lib/api';
import type { Equipment, Location } from '@/lib/types';
import { Drawer } from '@/components/ui/overlay';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form';

const empty = {
  name: '',
  model: '',
  manufacturer: '',
  category: '',
  serialNo: '',
  description: '',
  location: '',
  status: 'available',
  bookingRules: { minMinutes: 15, maxMinutes: 240, maxDaysAhead: 30, requiresApproval: false, requiresCertification: false, bufferMinutes: 10, costPerHour: 0 },
  training: { sopTitle: '', validityDays: 365 },
  calibration: { intervalDays: 0 },
};

export function EquipmentForm({ open, onOpenChange, equipment, onSaved }: { open: boolean; onOpenChange: (v: boolean) => void; equipment?: Equipment | null; onSaved?: (id: string) => void }) {
  const qc = useQueryClient();
  const { data: locs } = useQuery({ queryKey: ['locations'], queryFn: () => api<{ items: Location[] }>('/locations'), enabled: open });
  const [f, setF] = useState(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setF(
      equipment
        ? {
            name: equipment.name,
            model: equipment.model,
            manufacturer: equipment.manufacturer,
            category: equipment.category,
            serialNo: equipment.serialNo,
            description: equipment.description,
            location: equipment.location?._id ?? '',
            status: equipment.status,
            bookingRules: { ...equipment.bookingRules },
            training: { ...equipment.training },
            calibration: { intervalDays: equipment.calibration?.intervalDays ?? 0 },
          }
        : empty,
    );
  }, [open, equipment]);

  const save = useMutation({
    meta: { silent: true },
    mutationFn: () => (equipment ? patch<Equipment>(`/equipment/${equipment._id}`, f) : post<Equipment>('/equipment', f)),
    onSuccess: (e) => {
      toast.success(equipment ? 'Instrument updated' : `${e.name} added as ${e.assetTag}`);
      qc.invalidateQueries({ queryKey: ['equipment'] });
      qc.invalidateQueries({ queryKey: ['equipment-detail'] });
      onOpenChange(false);
      onSaved?.(e._id);
    },
    onError: (e) => {
      if (e instanceof ApiError) setErrors({ ...e.fields, _: e.message });
    },
  });

  const r = f.bookingRules;
  const setR = (k: keyof typeof r, v: number | boolean) => setF({ ...f, bookingRules: { ...r, [k]: v } });
  const rooms = locs?.items.filter((l) => l.type === 'room') ?? [];

  return (
    <Drawer
      open={open}
      onOpenChange={onOpenChange}
      title={equipment ? `Edit ${equipment.name}` : 'Add instrument'}
      subtitle={equipment ? equipment.assetTag : 'An asset tag is generated automatically'}
      width="w-[520px]"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" loading={save.isPending} onClick={() => save.mutate()} disabled={!f.name}>
            {equipment ? 'Save changes' : 'Add instrument'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Field label="Name" error={errors.name}>
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Bio-Rad CFX96 Touch" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Manufacturer">
            <Input value={f.manufacturer} onChange={(e) => setF({ ...f, manufacturer: e.target.value })} />
          </Field>
          <Field label="Model">
            <Input value={f.model} onChange={(e) => setF({ ...f, model: e.target.value })} />
          </Field>
          <Field label="Category" hint="Imaging, Molecular, Spectroscopy…">
            <Input value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} />
          </Field>
          <Field label="Serial number">
            <Input value={f.serialNo} onChange={(e) => setF({ ...f, serialNo: e.target.value })} className="font-mono" />
          </Field>
          <Field label="Room">
            <Select value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })}>
              <option value="">Unassigned</option>
              {rooms.map((l) => (
                <option key={l._id} value={l._id}>
                  {l.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status">
            <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
              <option value="available">Available</option>
              <option value="maintenance">Maintenance</option>
              <option value="out_of_service">Out of service</option>
            </Select>
          </Field>
        </div>
        <Field label="Description">
          <Textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </Field>

        <h3 className="mt-2 border-t border-line pt-4 text-[13px] font-semibold">Booking rules</h3>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Min (min)">
            <Input type="number" value={r.minMinutes} onChange={(e) => setR('minMinutes', +e.target.value)} />
          </Field>
          <Field label="Max (min)">
            <Input type="number" value={r.maxMinutes} onChange={(e) => setR('maxMinutes', +e.target.value)} />
          </Field>
          <Field label="Days ahead">
            <Input type="number" value={r.maxDaysAhead} onChange={(e) => setR('maxDaysAhead', +e.target.value)} />
          </Field>
          <Field label="Buffer (min)" hint="Cleaning / warm-up">
            <Input type="number" value={r.bufferMinutes} onChange={(e) => setR('bufferMinutes', +e.target.value)} />
          </Field>
          <Field label="Rate (ETB/h)" hint="Internal billing">
            <Input type="number" value={r.costPerHour} onChange={(e) => setR('costPerHour', +e.target.value)} />
          </Field>
          <Field label="Calibrate every" hint="Days; 0 = never">
            <Input type="number" value={f.calibration.intervalDays} onChange={(e) => setF({ ...f, calibration: { intervalDays: +e.target.value } })} />
          </Field>
        </div>
        <Checkbox checked={r.requiresApproval} onChange={(v) => setR('requiresApproval', v)} label="Bookings need manager approval" />
        <Checkbox checked={r.requiresCertification} onChange={(v) => setR('requiresCertification', v)} label="Training required before booking" hint="Only certified users can book. Certifications expire." />
        {r.requiresCertification && (
          <div className="grid grid-cols-[1fr_120px] gap-3">
            <Field label="SOP / training module">
              <Input value={f.training.sopTitle} onChange={(e) => setF({ ...f, training: { ...f.training, sopTitle: e.target.value } })} placeholder="SOP-IMG-02 Fluorescence microscopy" />
            </Field>
            <Field label="Valid (days)">
              <Input type="number" value={f.training.validityDays} onChange={(e) => setF({ ...f, training: { ...f.training, validityDays: +e.target.value } })} />
            </Field>
          </div>
        )}
        {errors._ && <p className="text-[13px] text-danger">{errors._}</p>}
      </div>
    </Drawer>
  );
}
