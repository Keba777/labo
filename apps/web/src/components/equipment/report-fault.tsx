'use client';
import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, post } from '@/lib/api';
import { useSession } from '@/lib/session';
import type { Equipment, Person } from '@/lib/types';
import { Modal } from '@/components/ui/overlay';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form';

export function ReportFault({ open, onOpenChange, equipmentId }: { open: boolean; onOpenChange: (v: boolean) => void; equipmentId?: string }) {
  const qc = useQueryClient();
  const { can } = useSession();
  const tech = can('maintenance:write');
  const { data: eq } = useQuery({ queryKey: ['equipment', 'all'], queryFn: () => api<{ items: Equipment[] }>('/equipment'), enabled: open });
  const { data: people } = useQuery({ queryKey: ['users'], queryFn: () => api<{ items: Person[] }>('/users'), enabled: open && tech });
  const [f, setF] = useState({ equipment: '', type: 'corrective', priority: 'medium', title: '', description: '', blocksEquipment: false, assignedTo: '' });

  useEffect(() => {
    if (open) setF({ equipment: equipmentId ?? '', type: 'corrective', priority: 'medium', title: '', description: '', blocksEquipment: false, assignedTo: '' });
  }, [open, equipmentId]);

  const save = useMutation({
    mutationFn: () => post<{ ticket: { code: string }; cancelledBookings: number }>('/maintenance', { ...f, assignedTo: f.assignedTo || undefined }),
    onSuccess: (r) => {
      toast.success(`${r.ticket.code} opened`, { description: r.cancelledBookings ? `Instrument blocked; ${r.cancelledBookings} future booking(s) cancelled and notified.` : 'The technicians have been notified.' });
      for (const k of ['maintenance', 'equipment', 'equipment-detail', 'board', 'dashboard']) qc.invalidateQueries({ queryKey: [k] });
      onOpenChange(false);
    },
  });

  return (
    <Modal
      open={open}
      onOpenChange={onOpenChange}
      title={tech ? 'New maintenance ticket' : 'Report a fault'}
      description={tech ? undefined : "Describe what happened. Critical faults take the instrument offline immediately."}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="primary" loading={save.isPending} disabled={!f.equipment || f.title.length < 4} onClick={() => save.mutate()}>
            {tech ? 'Open ticket' : 'Send report'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        <Field label="Instrument">
          <Select value={f.equipment} onChange={(e) => setF({ ...f, equipment: e.target.value })}>
            <option value="">Choose…</option>
            {eq?.items.map((e) => (
              <option key={e._id} value={e._id}>
                {e.name} · {e.assetTag}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="What's wrong?">
          <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Lid won't unlock after run" />
        </Field>
        <Field label="Details" hint="Error codes, what you were doing, whether samples were affected">
          <Textarea rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Type">
            <Select value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
              <option value="corrective">Fault / repair</option>
              {tech && <option value="preventive">Preventive</option>}
              {tech && <option value="calibration">Calibration</option>}
            </Select>
          </Field>
          <Field label="Priority">
            <Select value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical — unsafe to use</option>
            </Select>
          </Field>
        </div>
        {tech && (
          <>
            <Field label="Assign to">
              <Select value={f.assignedTo} onChange={(e) => setF({ ...f, assignedTo: e.target.value })}>
                <option value="">Unassigned</option>
                {people?.items
                  .filter((p) => ['technician', 'manager', 'admin'].includes(p.role))
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </Select>
            </Field>
            <Checkbox checked={f.blocksEquipment} onChange={(v) => setF({ ...f, blocksEquipment: v })} label="Take instrument out of service" hint="Sets it to maintenance and cancels future bookings (users are notified)." />
          </>
        )}
      </div>
    </Modal>
  );
}
