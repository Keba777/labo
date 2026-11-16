import { Router } from 'express';
import { z } from 'zod';
import { Booking, nextSeq, Project, ProjectNote, Sample, StockMovement, User } from '../models';
import { forbidden, notFound, parse } from '../lib/errors';
import { hasPerm, requirePerm } from '../middleware/auth';
import { audit } from '../lib/audit';
import { objectId, oid, pad } from '../lib/http';

export const projectsRouter = Router();

/* GET /projects */
projectsRouter.get('/', requirePerm('project:read'), async (req, res) => {
  const items = await Project.find({ lab: req.lab!.id }).sort({ status: 1, updatedAt: -1 }).populate('lead', 'name').populate('members', 'name').lean();
  const sampleCounts = await Sample.aggregate([
    { $match: { lab: req.lab!.id, project: { $ne: null }, status: { $in: ['stored', 'in_use'] } } },
    { $group: { _id: '$project', n: { $sum: 1 } } },
  ]);
  const sc = new Map(sampleCounts.map((s) => [String(s._id), s.n as number]));
  res.json({ items: items.map((p) => ({ ...p, samples: sc.get(String(p._id)) ?? 0 })) });
});

/* GET /projects/:id — with cost roll-up (instrument hours + reagents) */
projectsRouter.get('/:id', requirePerm('project:read'), async (req, res) => {
  const p = await Project.findOne({ _id: oid(req.params.id), lab: req.lab!.id }).populate('lead', 'name title').populate('members', 'name title').lean();
  if (!p) throw notFound('Project');

  const [bookings, consumption, samples, notes] = await Promise.all([
    Booking.find({ project: p._id, status: { $in: ['completed', 'checked_in', 'approved'] } }).populate('equipment', 'name bookingRules.costPerHour').populate('user', 'name').sort({ start: -1 }).lean(),
    StockMovement.aggregate([
      { $match: { project: p._id, type: 'consume' } },
      { $lookup: { from: 'inventoryitems', localField: 'item', foreignField: '_id', as: 'item' } },
      { $unwind: '$item' },
      { $group: { _id: '$item._id', name: { $first: '$item.name' }, unit: { $first: '$item.unit' }, used: { $sum: { $abs: '$quantity' } }, cost: { $sum: { $multiply: [{ $abs: '$quantity' }, '$item.unitCost'] } } } },
      { $sort: { cost: -1 } },
    ]),
    Sample.find({ project: p._id }).select('code type status box row col').sort({ createdAt: -1 }).limit(50).lean(),
    ProjectNote.find({ project: p._id }).sort({ createdAt: -1 }).populate('author', 'name').lean(),
  ]);

  let instrumentCost = 0;
  let hours = 0;
  const byInstrument = new Map<string, { name: string; hours: number; cost: number }>();
  for (const b of bookings) {
    if (b.status === 'approved') continue; // future bookings aren't costs yet
    const eq = b.equipment as unknown as { _id: string; name: string; bookingRules?: { costPerHour?: number } };
    const h = ((b.checkedOutAt ?? b.end).getTime() - (b.checkedInAt ?? b.start).getTime()) / 3_600_000;
    const c = h * (eq?.bookingRules?.costPerHour ?? 0);
    hours += h;
    instrumentCost += c;
    const row = byInstrument.get(String(eq._id)) ?? { name: eq.name, hours: 0, cost: 0 };
    row.hours += h;
    row.cost += c;
    byInstrument.set(String(eq._id), row);
  }
  const reagentCost = consumption.reduce((s, c) => s + c.cost, 0);
  const r2 = (n: number) => Math.round(n * 100) / 100;
  res.json({
    ...p,
    bookings: bookings.slice(0, 30),
    samples,
    notes,
    costs: {
      instrumentHours: r2(hours),
      instrumentCost: r2(instrumentCost),
      reagentCost: r2(reagentCost),
      total: r2(instrumentCost + reagentCost),
      byInstrument: Array.from(byInstrument.values()).map((x) => ({ ...x, hours: r2(x.hours), cost: r2(x.cost) })).sort((a, b) => b.cost - a.cost),
      byReagent: consumption.map((c) => ({ name: c.name, unit: c.unit, used: r2(c.used), cost: r2(c.cost) })),
    },
  });
});

const projectSchema = z.object({
  name: z.string().min(3).max(140),
  summary: z.string().max(2000).optional(),
  lead: objectId,
  members: z.array(objectId).max(50).optional(),
  status: z.enum(['planning', 'active', 'paused', 'completed']).optional(),
  startDate: z.coerce.date().optional(),
  endDate: z.coerce.date().optional(),
  budget: z.number().min(0).optional(),
  funding: z.string().max(120).optional(),
});

projectsRouter.post('/', requirePerm('project:write'), async (req, res) => {
  const body = parse(projectSchema, req.body);
  const ids = [body.lead, ...(body.members ?? [])];
  const count = await User.countDocuments({ _id: { $in: ids }, 'memberships.lab': req.lab!.id });
  if (count !== new Set(ids).size) throw notFound('One or more members');
  const code = `PRJ-${pad(await nextSeq('project'), 3)}`;
  const p = await Project.create({ ...body, members: Array.from(new Set(ids)), code, lab: req.lab!.id });
  audit(req, { action: 'project.create', entity: 'Project', entityId: p._id, summary: `Created ${code} ${p.name}` });
  res.status(201).json(p);
});

projectsRouter.patch('/:id', requirePerm('project:write'), async (req, res) => {
  const body = parse(projectSchema.partial(), req.body);
  const p = await Project.findOne({ _id: oid(req.params.id), lab: req.lab!.id });
  if (!p) throw notFound('Project');
  const isLead = String(p.lead) === String(req.user!._id);
  if (!isLead && !hasPerm(req, 'lab:manage')) throw forbidden('Only the project lead or a manager can edit this project');
  p.set(body);
  await p.save();
  audit(req, { action: 'project.update', entity: 'Project', entityId: p._id, summary: `Updated ${p.code}`, diff: body });
  res.json(p);
});

/* POST /projects/:id/notes — lab notebook entries */
projectsRouter.post('/:id/notes', requirePerm('project:read'), async (req, res) => {
  const body = parse(z.object({ title: z.string().min(2).max(160), body: z.string().max(20000).optional() }), req.body);
  const p = await Project.findOne({ _id: oid(req.params.id), lab: req.lab!.id }).lean();
  if (!p) throw notFound('Project');
  const member = p.members.some((m) => String(m) === String(req.user!._id)) || String(p.lead) === String(req.user!._id);
  if (!member && !hasPerm(req, 'lab:manage')) throw forbidden('Only project members can write notes');
  const n = await ProjectNote.create({ project: p._id, author: req.user!._id, title: body.title, body: body.body ?? '' });
  audit(req, { action: 'project.note', entity: 'Project', entityId: p._id, summary: `Note "${body.title}" on ${p.code}` });
  res.status(201).json(n);
});
