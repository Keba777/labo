import { Router } from 'express';
import { z } from 'zod';
import { Equipment, Incident, Location, MaintenanceTicket, nextSeq, User } from '../models';
import { AppError, forbidden, notFound, parse } from '../lib/errors';
import { hasPerm, requirePerm } from '../middleware/auth';
import { audit } from '../lib/audit';
import { emitToLab } from '../lib/realtime';
import { labUsersWithRoles, notify } from '../lib/notify';
import { objectId, oid, optionalId, pad, str } from '../lib/http';
import { cancelFutureBookings } from './booking.service';

export const maintenanceRouter = Router();
export const incidentsRouter = Router();

/* ───────────── Maintenance ───────────── */

maintenanceRouter.get('/', requirePerm('maintenance:read', 'maintenance:report'), async (req, res) => {
  const filter: Record<string, unknown> = { lab: req.lab!.id };
  if (str(req.query.equipment)) filter.equipment = oid(req.query.equipment, 'equipment');
  if (!hasPerm(req, 'maintenance:read')) filter.reportedBy = req.user!._id; // students see only their own reports
  const items = await MaintenanceTicket.find(filter)
    .sort({ updatedAt: -1 })
    .limit(300)
    .populate('equipment', 'name assetTag status')
    .populate('reportedBy', 'name')
    .populate('assignedTo', 'name')
    .lean();
  res.json({ items });
});

maintenanceRouter.post('/', requirePerm('maintenance:report', 'maintenance:write'), async (req, res) => {
  const body = parse(
    z.object({
      equipment: objectId,
      type: z.enum(['preventive', 'corrective', 'calibration']).default('corrective'),
      priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
      title: z.string().min(4).max(140),
      description: z.string().max(4000).optional(),
      blocksEquipment: z.boolean().optional(),
      assignedTo: optionalId,
      dueAt: z.coerce.date().optional(),
    }),
    req.body,
  );
  const eq = await Equipment.findOne({ _id: body.equipment, lab: req.lab!.id });
  if (!eq) throw notFound('Instrument');
  const canWrite = hasPerm(req, 'maintenance:write');
  // Reporters can flag a fault as blocking only if it's critical; technicians decide otherwise.
  const blocks = canWrite ? !!body.blocksEquipment : body.priority === 'critical';
  const code = `MT-${pad(await nextSeq('ticket'), 4)}`;
  const t = await MaintenanceTicket.create({
    ...body,
    assignedTo: canWrite ? body.assignedTo : undefined,
    blocksEquipment: blocks,
    code,
    lab: req.lab!.id,
    reportedBy: req.user!._id,
  });

  let cancelled = 0;
  if (blocks && eq.status !== 'retired') {
    eq.status = 'maintenance';
    await eq.save();
    cancelled = await cancelFutureBookings(req.lab!.id, eq._id, `${eq.name} taken out of service: ${t.title} (${code})`);
    emitToLab(req.lab!.id, 'board:changed', { equipment: eq._id });
  }
  audit(req, { action: 'maintenance.create', entity: 'MaintenanceTicket', entityId: t._id, summary: `${code} ${t.title} on ${eq.name}${blocks ? ` — instrument blocked, ${cancelled} booking(s) cancelled` : ''}` });

  const techs = await labUsersWithRoles(req.lab!.id, ['technician', 'manager']);
  notify(
    techs.filter((id) => String(id) !== String(req.user!._id)),
    { type: 'maintenance.new', lab: req.lab!.id, title: `${t.priority === 'critical' ? 'Critical fault' : 'New ticket'}: ${eq.name}`, body: t.title, link: '/maintenance', tone: t.priority === 'critical' || t.priority === 'high' ? 'danger' : 'info' },
  );
  if (t.assignedTo) notify([t.assignedTo], { type: 'maintenance.assigned', lab: req.lab!.id, title: `Assigned to you: ${code}`, body: `${eq.name} — ${t.title}`, link: '/maintenance', email: true });
  res.status(201).json({ ticket: t, cancelledBookings: cancelled });
});

maintenanceRouter.patch('/:id', requirePerm('maintenance:write'), async (req, res) => {
  const body = parse(
    z.object({
      status: z.enum(['open', 'in_progress', 'waiting_parts', 'resolved']).optional(),
      priority: z.enum(['low', 'medium', 'high', 'critical']).optional(),
      assignedTo: objectId.nullable().optional(),
      resolution: z.string().max(2000).optional(),
      blocksEquipment: z.boolean().optional(),
    }),
    req.body,
  );
  const t = await MaintenanceTicket.findOne({ _id: oid(req.params.id), lab: req.lab!.id });
  if (!t) throw notFound('Ticket');
  if (body.status === 'resolved' && !body.resolution && !t.resolution) {
    throw new AppError(422, 'VALIDATION_FAILED', 'Describe what was done before resolving', { resolution: 'Required' });
  }
  if (body.assignedTo && !(await User.exists({ _id: body.assignedTo, 'memberships.lab': req.lab!.id }))) throw notFound('Assignee');
  const before = { status: t.status, priority: t.priority, assignedTo: t.assignedTo };
  t.set({ ...body, ...(body.status === 'resolved' ? { resolvedAt: new Date() } : {}) });
  await t.save();

  const eq = await Equipment.findById(t.equipment);
  if (eq) {
    if (t.status === 'resolved' && eq.status === 'maintenance') {
      // Release the instrument only if no other blocking ticket is still open.
      const stillBlocked = await MaintenanceTicket.exists({ equipment: eq._id, blocksEquipment: true, status: { $ne: 'resolved' } });
      if (!stillBlocked) {
        eq.status = 'available';
        if (t.type === 'calibration' && eq.calibration?.intervalDays) {
          eq.set('calibration.lastAt', new Date());
          eq.set('calibration.nextDueAt', new Date(Date.now() + eq.calibration.intervalDays * 86_400_000));
        }
        await eq.save();
        emitToLab(req.lab!.id, 'board:changed', { equipment: eq._id });
      }
    } else if (body.blocksEquipment && t.status !== 'resolved' && eq.status === 'available') {
      eq.status = 'maintenance';
      await eq.save();
      await cancelFutureBookings(req.lab!.id, eq._id, `${eq.name} taken out of service (${t.code})`);
      emitToLab(req.lab!.id, 'board:changed', { equipment: eq._id });
    }
  }
  audit(req, { action: 'maintenance.update', entity: 'MaintenanceTicket', entityId: t._id, summary: `${t.code} → ${t.status}`, diff: { before, after: body } });
  if (body.assignedTo && String(body.assignedTo) !== String(before.assignedTo)) {
    notify([body.assignedTo], { type: 'maintenance.assigned', lab: req.lab!.id, title: `Assigned to you: ${t.code}`, body: t.title, link: '/maintenance', email: true });
  }
  if (t.status === 'resolved' && before.status !== 'resolved' && t.reportedBy) {
    notify([t.reportedBy], { type: 'maintenance.resolved', lab: req.lab!.id, title: `Resolved: ${t.code}`, body: t.resolution ?? '', link: '/maintenance', tone: 'success' });
  }
  res.json(t);
});

/* ───────────── Incidents ───────────── */

incidentsRouter.get('/', requirePerm('incident:read', 'incident:write'), async (req, res) => {
  const filter: Record<string, unknown> = { lab: req.lab!.id };
  if (!hasPerm(req, 'incident:read')) filter.reportedBy = req.user!._id;
  const items = await Incident.find(filter).sort({ occurredAt: -1 }).limit(200).populate('reportedBy', 'name').populate('location', 'name path').lean();
  res.json({ items });
});

incidentsRouter.post('/', requirePerm('incident:write'), async (req, res) => {
  const body = parse(
    z.object({
      type: z.enum(['spill', 'injury', 'exposure', 'fire', 'equipment', 'near_miss', 'other']),
      severity: z.enum(['minor', 'moderate', 'major', 'critical']),
      title: z.string().min(4).max(140),
      description: z.string().max(4000).optional(),
      location: optionalId,
      occurredAt: z.coerce.date().optional(),
    }),
    req.body,
  );
  if (body.location && !(await Location.exists({ _id: body.location, lab: req.lab!.id }))) throw notFound('Location');
  const code = `INC-${pad(await nextSeq('incident'), 4)}`;
  const inc = await Incident.create({ ...body, code, lab: req.lab!.id, reportedBy: req.user!._id });
  audit(req, { action: 'incident.report', entity: 'Incident', entityId: inc._id, summary: `${code} ${body.severity} ${body.type}: ${body.title}` });
  const managers = await labUsersWithRoles(req.lab!.id, ['manager', 'admin']);
  notify(managers, {
    type: 'incident.new',
    lab: req.lab!.id,
    title: `Incident reported: ${body.title}`,
    body: `${body.severity} · ${body.type.replace('_', ' ')}`,
    link: '/incidents',
    tone: body.severity === 'minor' ? 'warning' : 'danger',
    email: body.severity !== 'minor',
  });
  res.status(201).json(inc);
});

incidentsRouter.patch('/:id', requirePerm('incident:manage'), async (req, res) => {
  const body = parse(
    z.object({
      status: z.enum(['open', 'investigating', 'closed']).optional(),
      addAction: z.string().min(2).max(500).optional(),
      toggleAction: z.string().optional(),
    }),
    req.body,
  );
  const inc = await Incident.findOne({ _id: oid(req.params.id), lab: req.lab!.id });
  if (!inc) throw notFound('Incident');
  if (body.status === 'closed' && inc.actions.some((a) => !a.done)) {
    throw new AppError(409, 'OPEN_ACTIONS', 'Complete all corrective actions before closing');
  }
  if (body.status) inc.status = body.status;
  if (body.addAction) inc.actions.push({ text: body.addAction, by: req.user!._id, done: false, at: new Date() });
  if (body.toggleAction) {
    const a = inc.actions.id(body.toggleAction);
    if (!a) throw notFound('Action');
    a.done = !a.done;
  }
  await inc.save();
  audit(req, { action: 'incident.update', entity: 'Incident', entityId: inc._id, summary: `${inc.code} updated`, diff: body });
  res.json(inc);
});

export const assertCanSee = (ok: boolean) => {
  if (!ok) throw forbidden();
};
