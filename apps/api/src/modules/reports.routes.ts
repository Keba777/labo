import { Router } from 'express';
import { AuditLog, Booking, Certification, Equipment, Incident, InventoryItem, InventoryLot, MaintenanceTicket, Sample, User } from '../models';
import { requirePerm } from '../middleware/auth';
import { can } from '../lib/permissions';
import { intParam, toCsv } from '../lib/http';

export const dashboardRouter = Router();
export const reportsRouter = Router();

/* GET /dashboard — role-aware landing data */
dashboardRouter.get('/', requirePerm('equipment:read'), async (req, res) => {
  const lab = req.lab!.id;
  const now = new Date();
  const in30 = new Date(now.getTime() + 30 * 86_400_000);
  const isManager = can(req.lab!.role, 'booking:approve');

  const [statusCounts, myUpcoming, pending, lowStock, expiringLots, samplesStored, openTickets, calDue, certsExpiring, activity, weekBookings] = await Promise.all([
    Equipment.aggregate([{ $match: { lab, deletedAt: null } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Booking.find({ lab, user: req.user!._id, status: { $in: ['pending', 'approved', 'checked_in'] }, end: { $gte: now } })
      .sort({ start: 1 })
      .limit(6)
      .populate('equipment', 'name assetTag image')
      .lean(),
    isManager
      ? Booking.find({ lab, status: 'pending', start: { $gte: now } }).sort({ start: 1 }).limit(6).populate('equipment', 'name').populate('user', 'name reliability').lean()
      : Promise.resolve([]),
    InventoryItem.find({ lab, deletedAt: null, reorderLevel: { $gt: 0 }, $expr: { $lte: ['$quantity', '$reorderLevel'] } }).select('name quantity unit reorderLevel').limit(8).lean(),
    InventoryLot.find({ lab, status: 'active', quantity: { $gt: 0 }, expiresAt: { $lte: in30 } }).sort({ expiresAt: 1 }).limit(8).populate('item', 'name unit').lean(),
    Sample.countDocuments({ lab, status: { $in: ['stored', 'in_use'] } }),
    MaintenanceTicket.countDocuments({ lab, status: { $ne: 'resolved' } }),
    Equipment.find({ lab, deletedAt: null, 'calibration.intervalDays': { $gt: 0 }, 'calibration.nextDueAt': { $lte: in30 } }).select('name calibration').sort({ 'calibration.nextDueAt': 1 }).limit(6).lean(),
    Certification.find({ user: req.user!._id, revokedAt: null, expiresAt: { $gt: now, $lte: in30 } }).populate('equipment', 'name').lean(),
    AuditLog.find({ lab }).sort({ seq: -1 }).limit(12).select('actorName action summary createdAt entity entityId').lean(),
    // bookings per day for the last 14 days (sparkline)
    Booking.aggregate([
      { $match: { lab, start: { $gte: new Date(now.getTime() - 13 * 86_400_000) }, status: { $in: ['approved', 'checked_in', 'completed'] } } },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$start' } }, n: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]),
  ]);

  const status = Object.fromEntries(statusCounts.map((s) => [s._id, s.n]));
  const days: { day: string; n: number }[] = [];
  const wb = new Map(weekBookings.map((w) => [w._id as string, w.n as number]));
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86_400_000).toISOString().slice(0, 10);
    days.push({ day: d, n: wb.get(d) ?? 0 });
  }

  res.json({
    kpis: {
      instruments: Object.values(status).reduce((a: number, b) => a + (b as number), 0),
      available: status.available ?? 0,
      inUse: status.in_use ?? 0,
      maintenance: (status.maintenance ?? 0) + (status.out_of_service ?? 0),
      pendingApprovals: isManager ? await Booking.countDocuments({ lab, status: 'pending', start: { $gte: now } }) : null,
      lowStock: lowStock.length,
      expiringLots: expiringLots.length,
      samplesStored,
      openTickets,
    },
    bookingsTrend: days,
    myUpcoming,
    pending,
    alerts: {
      lowStock,
      expiringLots,
      calibrationDue: calDue,
      certificationsExpiring: certsExpiring,
    },
    activity,
  });
});

/* GET /reports/overview?weeks=8 */
reportsRouter.get('/overview', requirePerm('report:read'), async (req, res) => {
  const lab = req.lab!.id;
  const weeks = intParam(req.query.weeks, 8, 52);
  const since = new Date(Date.now() - weeks * 7 * 86_400_000);
  const durationMin = { $divide: [{ $subtract: [{ $ifNull: ['$checkedOutAt', '$end'] }, { $ifNull: ['$checkedInAt', '$start'] }] }, 60000] };

  const [heat, top, outcomes, weekly, consumption, incidents, members] = await Promise.all([
    // Heatmap: weekday × hour of booked time (Africa/Addis_Ababa local time)
    Booking.aggregate([
      { $match: { lab, start: { $gte: since }, status: { $in: ['completed', 'checked_in', 'approved'] } } },
      { $project: { dow: { $isoDayOfWeek: { date: '$start', timezone: 'Africa/Addis_Ababa' } }, hour: { $hour: { date: '$start', timezone: 'Africa/Addis_Ababa' } }, minutes: durationMin } },
      { $group: { _id: { dow: '$dow', hour: '$hour' }, minutes: { $sum: '$minutes' } } },
    ]),
    Booking.aggregate([
      { $match: { lab, start: { $gte: since }, status: { $in: ['completed', 'checked_in'] } } },
      { $group: { _id: '$equipment', minutes: { $sum: durationMin }, sessions: { $sum: 1 } } },
      { $sort: { minutes: -1 } },
      { $limit: 8 },
      { $lookup: { from: 'equipment', localField: '_id', foreignField: '_id', as: 'e' } },
      { $unwind: '$e' },
      { $project: { name: '$e.name', category: '$e.category', hours: { $round: [{ $divide: ['$minutes', 60] }, 1] }, sessions: 1 } },
    ]),
    Booking.aggregate([{ $match: { lab, start: { $gte: since, $lte: new Date() } } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Booking.aggregate([
      { $match: { lab, start: { $gte: since }, status: { $in: ['completed', 'checked_in', 'no_show'] } } },
      { $group: { _id: { $dateTrunc: { date: '$start', unit: 'week', startOfWeek: 'monday' } }, hours: { $sum: { $cond: [{ $eq: ['$status', 'no_show'] }, 0, durationMin] } }, noShows: { $sum: { $cond: [{ $eq: ['$status', 'no_show'] }, 1, 0] } } } },
      { $sort: { _id: 1 } },
    ]),
    InventoryItem.aggregate([
      { $match: { lab, deletedAt: null } },
      { $group: { _id: '$category', value: { $sum: { $multiply: ['$quantity', '$unitCost'] } }, items: { $sum: 1 } } },
      { $sort: { value: -1 } },
    ]),
    Incident.aggregate([
      { $match: { lab, occurredAt: { $gte: new Date(Date.now() - 180 * 86_400_000) } } },
      { $group: { _id: { m: { $dateToString: { format: '%Y-%m', date: '$occurredAt' } }, sev: '$severity' }, n: { $sum: 1 } } },
      { $sort: { '_id.m': 1 } },
    ]),
    User.countDocuments({ 'memberships.lab': lab, status: 'active' }),
  ]);

  const o = Object.fromEntries(outcomes.map((x) => [x._id, x.n as number]));
  const finished = (o.completed ?? 0) + (o.no_show ?? 0);
  res.json({
    weeks,
    heatmap: heat.map((h) => ({ dow: h._id.dow, hour: h._id.hour, hours: Math.round((h.minutes / 60) * 10) / 10 })),
    topInstruments: top,
    weekly: weekly.map((w) => ({ week: w._id, hours: Math.round(w.hours / 6) / 10, noShows: w.noShows })),
    outcomes: o,
    noShowRate: finished ? Math.round(((o.no_show ?? 0) / finished) * 1000) / 10 : 0,
    inventoryValue: consumption.map((c) => ({ category: c._id, value: Math.round(c.value), items: c.items })),
    incidents: incidents.map((i) => ({ month: i._id.m, severity: i._id.sev, n: i.n })),
    members,
  });
});

/* GET /reports/export/:kind.csv */
reportsRouter.get('/export/:kind', requirePerm('report:read'), async (req, res) => {
  const lab = req.lab!.id;
  const kind = String(req.params.kind).replace(/\.csv$/, '');
  let csv = '';
  if (kind === 'bookings') {
    const rows = await Booking.find({ lab }).sort({ start: -1 }).limit(5000).populate('equipment', 'name assetTag').populate('user', 'name email').populate('project', 'code').lean();
    csv = toCsv(
      rows.map((b) => ({
        instrument: (b.equipment as unknown as { name: string })?.name,
        asset_tag: (b.equipment as unknown as { assetTag: string })?.assetTag,
        user: (b.user as unknown as { name: string })?.name,
        email: (b.user as unknown as { email: string })?.email,
        project: (b.project as unknown as { code: string })?.code ?? '',
        start: b.start,
        end: b.end,
        status: b.status,
        checked_in: b.checkedInAt,
        checked_out: b.checkedOutAt,
        purpose: b.purpose,
      })),
      ['instrument', 'asset_tag', 'user', 'email', 'project', 'start', 'end', 'status', 'checked_in', 'checked_out', 'purpose'],
    );
  } else if (kind === 'inventory') {
    const rows = await InventoryLot.find({ lab, status: 'active' }).populate('item', 'name sku casNumber unit unitCost hazards').populate('location', 'path').lean();
    csv = toCsv(
      rows.map((l) => {
        const i = l.item as unknown as { name: string; sku: string; casNumber: string; unit: string; unitCost: number; hazards: string[] };
        return { sku: i.sku, name: i.name, cas: i.casNumber, lot: l.lotNumber, quantity: l.quantity, unit: i.unit, value: Math.round(l.quantity * i.unitCost * 100) / 100, expires: l.expiresAt, location: (l.location as unknown as { path: string })?.path ?? '', hazards: i.hazards.join(' ') };
      }),
      ['sku', 'name', 'cas', 'lot', 'quantity', 'unit', 'value', 'expires', 'location', 'hazards'],
    );
  } else if (kind === 'samples') {
    const rows = await Sample.find({ lab }).populate('box', 'path').populate('project', 'code').populate('owner', 'name').lean();
    csv = toCsv(
      rows.map((s) => ({ code: s.code, type: s.type, name: s.name, status: s.status, volume: s.volume, unit: s.unit, location: (s.box as unknown as { path: string })?.path ?? '', row: s.row != null ? 'ABCDEFGHIJKL'[s.row] : '', col: s.col != null ? s.col + 1 : '', project: (s.project as unknown as { code: string })?.code ?? '', owner: (s.owner as unknown as { name: string })?.name ?? '', collected: s.collectedAt })),
      ['code', 'type', 'name', 'status', 'volume', 'unit', 'location', 'row', 'col', 'project', 'owner', 'collected'],
    );
  } else {
    return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Unknown export' } });
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="labo-${kind}-${new Date().toISOString().slice(0, 10)}.csv"`);
  res.send('﻿' + csv);
});
