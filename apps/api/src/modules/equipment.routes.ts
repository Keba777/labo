import { Router } from 'express';
import { z } from 'zod';
import { Booking, Certification, Equipment, MaintenanceTicket, nextSeq, User } from '../models';
import { EQUIPMENT_STATUS } from '../models/equipment';
import { notFound, parse } from '../lib/errors';
import { requirePerm } from '../middleware/auth';
import { audit, diffOf } from '../lib/audit';
import { emitToLab } from '../lib/realtime';
import { escapeRegex, oid, optionalId, pad, str } from '../lib/http';
import { createBooking, transitionBooking } from './booking.service';

export const equipmentRouter = Router();
export const bookingsRouter = Router();

const rulesSchema = z.object({
  minMinutes: z.number().int().min(5).max(1440),
  maxMinutes: z.number().int().min(5).max(10080),
  maxDaysAhead: z.number().int().min(1).max(365),
  requiresApproval: z.boolean(),
  requiresCertification: z.boolean(),
  bufferMinutes: z.number().int().min(0).max(240),
  costPerHour: z.number().min(0),
});

const equipmentSchema = z.object({
  name: z.string().min(2).max(120),
  model: z.string().max(120).optional(),
  manufacturer: z.string().max(120).optional(),
  category: z.string().max(60).optional(),
  serialNo: z.string().max(80).optional(),
  description: z.string().max(2000).optional(),
  image: z.string().max(500).optional(),
  location: optionalId,
  status: z.enum(EQUIPMENT_STATUS).optional(),
  bookingRules: rulesSchema.partial().optional(),
  training: z.object({ sopTitle: z.string().max(200), validityDays: z.number().int().min(1).max(3650) }).partial().optional(),
  calibration: z.object({ intervalDays: z.number().int().min(0).max(3650) }).optional(),
});

/* GET /equipment */
equipmentRouter.get('/', requirePerm('equipment:read'), async (req, res) => {
  const filter: Record<string, unknown> = { lab: req.lab!.id, deletedAt: null };
  const q = str(req.query.q);
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ name: rx }, { model: rx }, { manufacturer: rx }, { assetTag: rx }];
  }
  if (str(req.query.status)) filter.status = req.query.status;
  if (str(req.query.category)) filter.category = req.query.category;
  const items = await Equipment.find(filter).populate('location', 'name path').sort({ name: 1 }).lean();

  // Certified-for-me flag lets the UI show a lock on instruments the user can't book yet.
  const myCerts = await Certification.find({ user: req.user!._id, revokedAt: null, expiresAt: { $gt: new Date() } }).select('equipment expiresAt').lean();
  const certMap = new Map(myCerts.map((c) => [String(c.equipment), c.expiresAt]));
  const now = new Date();
  res.json({
    items: items.map((e) => ({
      ...e,
      myCertificationExpiresAt: certMap.get(String(e._id)) ?? null,
      calibrationOverdue: !!(e.calibration?.intervalDays && e.calibration.nextDueAt && e.calibration.nextDueAt < now),
    })),
    categories: await Equipment.distinct('category', { lab: req.lab!.id, deletedAt: null }),
  });
});

/* GET /equipment/:id */
equipmentRouter.get('/:id', requirePerm('equipment:read'), async (req, res) => {
  const e = await Equipment.findOne({ _id: oid(req.params.id), lab: req.lab!.id, deletedAt: null }).populate('location', 'name path safetyLevel ppe').lean();
  if (!e) throw notFound('Instrument');
  const now = new Date();
  const since = new Date(now.getTime() - 30 * 86_400_000);
  const [upcoming, certified, tickets, usage30, myCert, recent] = await Promise.all([
    Booking.find({ equipment: e._id, status: { $in: ['pending', 'approved', 'checked_in'] }, end: { $gte: now } })
      .sort({ start: 1 })
      .limit(8)
      .populate('user', 'name')
      .lean(),
    Certification.find({ equipment: e._id, revokedAt: null, expiresAt: { $gt: now } }).populate('user', 'name title').sort({ expiresAt: 1 }).lean(),
    MaintenanceTicket.find({ equipment: e._id }).sort({ createdAt: -1 }).limit(10).populate('assignedTo', 'name').lean(),
    Booking.aggregate([
      { $match: { equipment: e._id, status: { $in: ['completed', 'checked_in'] }, start: { $gte: since } } },
      { $project: { day: { $dateToString: { format: '%Y-%m-%d', date: '$start' } }, minutes: { $divide: [{ $subtract: [{ $ifNull: ['$checkedOutAt', '$end'] }, { $ifNull: ['$checkedInAt', '$start'] }] }, 60000] } } },
      { $group: { _id: '$day', minutes: { $sum: '$minutes' } } },
      { $sort: { _id: 1 } },
    ]),
    Certification.findOne({ equipment: e._id, user: req.user!._id, revokedAt: null, expiresAt: { $gt: now } }).lean(),
    Booking.find({ equipment: e._id, status: { $in: ['completed', 'no_show'] } }).sort({ start: -1 }).limit(10).populate('user', 'name').lean(),
  ]);
  const totalMin30 = usage30.reduce((s, d) => s + d.minutes, 0);
  res.json({
    ...e,
    upcoming,
    certified,
    tickets,
    recent,
    usage30: usage30.map((d) => ({ day: d._id, hours: Math.round((d.minutes / 60) * 10) / 10 })),
    stats: {
      hours30: Math.round(totalMin30 / 6) / 10,
      utilization30: Math.round((totalMin30 / (30 * 10 * 60)) * 100), // vs a 10h working day
      openTickets: tickets.filter((t) => t.status !== 'resolved').length,
    },
    myCertificationExpiresAt: myCert?.expiresAt ?? null,
  });
});

/* POST /equipment */
equipmentRouter.post('/', requirePerm('equipment:write'), async (req, res) => {
  const body = parse(equipmentSchema, req.body);
  const n = await nextSeq('equipment');
  const calibration = body.calibration?.intervalDays
    ? { intervalDays: body.calibration.intervalDays, lastAt: new Date(), nextDueAt: new Date(Date.now() + body.calibration.intervalDays * 86_400_000) }
    : undefined;
  const e = await Equipment.create({ ...body, calibration, lab: req.lab!.id, assetTag: `LB-EQ-${pad(n, 4)}` });
  audit(req, { action: 'equipment.create', entity: 'Equipment', entityId: e._id, summary: `Added ${e.name} (${e.assetTag})` });
  emitToLab(req.lab!.id, 'board:changed');
  res.status(201).json(e);
});

/* PATCH /equipment/:id */
equipmentRouter.patch('/:id', requirePerm('equipment:write'), async (req, res) => {
  const body = parse(equipmentSchema.partial(), req.body);
  const e = await Equipment.findOne({ _id: oid(req.params.id), lab: req.lab!.id, deletedAt: null });
  if (!e) throw notFound('Instrument');
  const before = e.toObject();
  const { bookingRules, training, calibration, ...rest } = body;
  e.set(rest);
  if (bookingRules) e.set('bookingRules', { ...before.bookingRules, ...bookingRules });
  if (training) e.set('training', { ...before.training, ...training });
  if (calibration) e.set('calibration.intervalDays', calibration.intervalDays);
  await e.save();
  const diff = diffOf(before as Record<string, unknown>, e.toObject() as Record<string, unknown>);
  delete diff.updatedAt;
  audit(req, { action: 'equipment.update', entity: 'Equipment', entityId: e._id, summary: `Updated ${e.name}`, diff });
  emitToLab(req.lab!.id, 'board:changed');
  res.json(e);
});

/* POST /equipment/:id/calibrate */
equipmentRouter.post('/:id/calibrate', requirePerm('equipment:write'), async (req, res) => {
  const body = parse(z.object({ note: z.string().max(500).optional() }), req.body ?? {});
  const e = await Equipment.findOne({ _id: oid(req.params.id), lab: req.lab!.id });
  if (!e) throw notFound('Instrument');
  const interval = e.calibration?.intervalDays || 180;
  e.set('calibration', { intervalDays: interval, lastAt: new Date(), nextDueAt: new Date(Date.now() + interval * 86_400_000) });
  await e.save();
  audit(req, { action: 'equipment.calibrate', entity: 'Equipment', entityId: e._id, summary: `Calibrated ${e.name}${body.note ? ` — ${body.note}` : ''}` });
  res.json(e);
});

/* DELETE /equipment/:id — soft delete (retire) */
equipmentRouter.delete('/:id', requirePerm('equipment:write'), async (req, res) => {
  const e = await Equipment.findOneAndUpdate({ _id: oid(req.params.id), lab: req.lab!.id }, { $set: { status: 'retired', deletedAt: new Date() } });
  if (!e) throw notFound('Instrument');
  audit(req, { action: 'equipment.retire', entity: 'Equipment', entityId: e._id, summary: `Retired ${e.name}` });
  res.json({ ok: true });
});

/* ───────────── Bookings ───────────── */

/* GET /bookings?from&to&equipment&mine&status */
bookingsRouter.get('/', requirePerm('booking:read'), async (req, res) => {
  const filter: Record<string, unknown> = { lab: req.lab!.id };
  const from = str(req.query.from) ? new Date(String(req.query.from)) : null;
  const to = str(req.query.to) ? new Date(String(req.query.to)) : null;
  if (from && !isNaN(+from)) filter.end = { $gte: from };
  if (to && !isNaN(+to)) filter.start = { $lte: to };
  if (str(req.query.equipment)) filter.equipment = oid(req.query.equipment, 'equipment');
  if (req.query.mine === '1') filter.user = req.user!._id;
  if (str(req.query.status)) filter.status = { $in: String(req.query.status).split(',') };
  const limit = Math.min(Number(req.query.limit) || 500, 1000);
  const items = await Booking.find(filter)
    .sort({ start: req.query.sort === 'desc' ? -1 : 1 })
    .limit(limit)
    .populate('equipment', 'name assetTag category image')
    .populate('user', 'name email reliability')
    .populate('project', 'code name')
    .lean();
  res.json({ items });
});

const createSchema = z
  .object({
    equipment: z.string(),
    start: z.coerce.date(),
    end: z.coerce.date(),
    purpose: z.string().max(300).optional(),
    project: optionalId,
    repeatWeeks: z.number().int().min(0).max(15).optional(),
    forUser: optionalId,
  })
  .refine((b) => b.end > b.start, { message: 'End must be after start', path: ['end'] });

/* POST /bookings */
bookingsRouter.post('/', requirePerm('booking:create'), async (req, res) => {
  const body = parse(createSchema, req.body);
  oid(body.equipment, 'equipment');
  if (body.forUser) {
    const u = await User.exists({ _id: body.forUser, 'memberships.lab': req.lab!.id });
    if (!u) throw notFound('User');
  }
  const created = await createBooking(req, body);
  res.status(201).json({ items: created });
});

for (const action of ['approve', 'reject', 'cancel', 'checkin', 'checkout'] as const) {
  bookingsRouter.post(`/:id/${action}`, requirePerm('booking:read'), async (req, res) => {
    const { note } = parse(z.object({ note: z.string().max(300).optional() }), req.body ?? {});
    const b = await transitionBooking(req, String(oid(req.params.id)), action, note);
    res.json(b);
  });
}
