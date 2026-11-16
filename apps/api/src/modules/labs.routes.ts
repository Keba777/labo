import { Router } from 'express';
import { z } from 'zod';
import { Booking, Equipment, Lab, Location, Sample, User } from '../models';
import { badRequest, notFound, parse } from '../lib/errors';
import { requirePerm } from '../middleware/auth';
import { audit } from '../lib/audit';
import { objectId, oid } from '../lib/http';

export const labsRouter = Router();
export const locationsRouter = Router();

/* GET /labs/current */
labsRouter.get('/current', requirePerm('equipment:read'), async (req, res) => {
  const lab = await Lab.findById(req.lab!.id).lean();
  if (!lab) throw notFound('Lab');
  res.json(lab);
});

/* PATCH /labs/current/settings */
labsRouter.patch('/current/settings', requirePerm('lab:manage'), async (req, res) => {
  const hhmm = z.string().regex(/^\d{2}:\d{2}$/);
  const body = parse(
    z.object({
      name: z.string().min(2).max(80).optional(),
      description: z.string().max(500).optional(),
      settings: z
        .object({ bookingBufferMin: z.number().int().min(0).max(120), openFrom: hhmm, openTo: hhmm, noShowGraceMin: z.number().int().min(5).max(120) })
        .partial()
        .optional(),
    }),
    req.body,
  );
  const lab = await Lab.findById(req.lab!.id);
  if (!lab) throw notFound('Lab');
  if (body.name) lab.name = body.name;
  if (body.description !== undefined) lab.description = body.description;
  if (body.settings) Object.assign(lab.settings!, body.settings);
  await lab.save();
  audit(req, { action: 'lab.update', entity: 'Lab', entityId: lab._id, summary: 'Updated lab settings', diff: body });
  res.json(lab);
});

/**
 * GET /labs/board — the live lab board: each room, its instruments,
 * who is on them right now and what's next.
 */
labsRouter.get('/board', requirePerm('equipment:read'), async (req, res) => {
  const now = new Date();
  const [rooms, equipment, current, upcoming] = await Promise.all([
    Location.find({ lab: req.lab!.id, type: 'room' }).sort({ name: 1 }).lean(),
    Equipment.find({ lab: req.lab!.id, deletedAt: null, status: { $ne: 'retired' } }).sort({ name: 1 }).lean(),
    Booking.find({ lab: req.lab!.id, status: 'checked_in' }).populate('user', 'name').lean(),
    Booking.find({ lab: req.lab!.id, status: 'approved', start: { $gte: now, $lte: new Date(now.getTime() + 24 * 3600_000) } })
      .sort({ start: 1 })
      .populate('user', 'name')
      .lean(),
  ]);
  const curBy = new Map(current.map((b) => [String(b.equipment), b]));
  const nextBy = new Map<string, (typeof upcoming)[number]>();
  for (const b of upcoming) if (!nextBy.has(String(b.equipment))) nextBy.set(String(b.equipment), b);

  const toItem = (e: (typeof equipment)[number]) => {
    const c = curBy.get(String(e._id));
    const n = nextBy.get(String(e._id));
    return {
      id: e._id,
      name: e.name,
      assetTag: e.assetTag,
      category: e.category,
      status: e.status,
      current: c ? { bookingId: c._id, user: (c.user as unknown as { name: string })?.name, since: c.checkedInAt, until: c.end } : null,
      next: n ? { bookingId: n._id, user: (n.user as unknown as { name: string })?.name, start: n.start, end: n.end } : null,
    };
  };
  const byRoom = rooms.map((r) => ({
    id: r._id,
    name: r.name,
    safetyLevel: r.safetyLevel,
    ppe: r.ppe,
    equipment: equipment.filter((e) => String(e.location) === String(r._id)).map(toItem),
  }));
  const unassigned = equipment.filter((e) => !rooms.some((r) => String(r._id) === String(e.location))).map(toItem);
  if (unassigned.length) byRoom.push({ id: null as never, name: 'Unassigned', safetyLevel: '', ppe: [], equipment: unassigned });
  const people = new Set(current.map((b) => String((b.user as unknown as { _id: string })?._id)));
  res.json({ rooms: byRoom, stats: { inUse: current.length, peopleIn: people.size, total: equipment.length }, at: now });
});

/* ───────────── Locations ───────────── */

/* GET /locations — flat list; the client builds the tree */
locationsRouter.get('/', requirePerm('sample:read', 'inventory:read'), async (req, res) => {
  const locs = await Location.find({ lab: req.lab!.id }).sort({ path: 1 }).lean();
  const occupancy = await Sample.aggregate([
    { $match: { lab: req.lab!.id, status: { $in: ['stored', 'in_use'] }, box: { $ne: null } } },
    { $group: { _id: '$box', n: { $sum: 1 } } },
  ]);
  const occ = new Map(occupancy.map((o) => [String(o._id), o.n as number]));
  res.json({ items: locs.map((l) => ({ ...l, used: l.type === 'box' ? occ.get(String(l._id)) ?? 0 : undefined })) });
});

/* POST /locations */
locationsRouter.post('/', requirePerm('lab:manage', 'sample:write'), async (req, res) => {
  const body = parse(
    z.object({
      parent: objectId.nullable().optional(),
      type: z.enum(['room', 'storage', 'shelf', 'rack', 'box']),
      name: z.string().min(1).max(80),
      code: z.string().max(20).optional(),
      grid: z.object({ rows: z.number().int().min(1).max(12), cols: z.number().int().min(1).max(12) }).optional(),
      conditions: z.object({ tempC: z.number().optional(), kind: z.string().optional() }).optional(),
      safetyLevel: z.string().optional(),
      ppe: z.array(z.string()).optional(),
    }),
    req.body,
  );
  let path = body.name;
  if (body.parent) {
    const parent = await Location.findOne({ _id: body.parent, lab: req.lab!.id }).lean();
    if (!parent) throw notFound('Parent location');
    if (parent.type === 'box') throw badRequest('A box cannot contain other locations');
    path = `${parent.path} / ${body.name}`;
  } else if (body.type !== 'room') {
    throw badRequest('Only rooms can be top-level locations');
  }
  if (body.type === 'box' && !body.grid) body.grid = { rows: 9, cols: 9 };
  const loc = await Location.create({ ...body, lab: req.lab!.id, path });
  audit(req, { action: 'location.create', entity: 'Location', entityId: loc._id, summary: `Created ${body.type} ${path}` });
  res.status(201).json(loc);
});

/* GET /locations/:id/grid — a box with its samples, for the visual grid */
locationsRouter.get('/:id/grid', requirePerm('sample:read'), async (req, res) => {
  const box = await Location.findOne({ _id: oid(req.params.id), lab: req.lab!.id, type: 'box' }).lean();
  if (!box) throw notFound('Box');
  const samples = await Sample.find({ box: box._id, status: { $in: ['stored', 'in_use'] } })
    .select('code name type status row col volume unit owner project')
    .populate('owner', 'name')
    .populate('project', 'code name')
    .lean();
  res.json({ box, samples });
});

export async function memberCount(labId: unknown) {
  return User.countDocuments({ 'memberships.lab': labId, status: 'active' });
}
