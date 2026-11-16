import { Router } from 'express';
import { AuditLog, Equipment, InventoryItem, InventoryLot, Notification, Project, Sample, User } from '../models';
import { AppError } from '../lib/errors';
import { requirePerm } from '../middleware/auth';
import { escapeRegex, intParam, oid, str } from '../lib/http';
import { GENESIS, hashEntry } from '../lib/hashchain';
import { can } from '../lib/permissions';

export const notificationsRouter = Router();
export const auditRouter = Router();
export const searchRouter = Router();
export const scanRouter = Router();

/* ───────────── Notifications (user-scoped, not lab-scoped) ───────────── */
notificationsRouter.get('/', async (req, res) => {
  const [items, unread] = await Promise.all([
    Notification.find({ user: req.user!._id }).sort({ createdAt: -1 }).limit(intParam(req.query.limit, 30, 100)).lean(),
    Notification.countDocuments({ user: req.user!._id, readAt: null }),
  ]);
  res.json({ items, unread });
});

notificationsRouter.post('/read-all', async (req, res) => {
  await Notification.updateMany({ user: req.user!._id, readAt: null }, { $set: { readAt: new Date() } });
  res.json({ ok: true });
});

notificationsRouter.post('/:id/read', async (req, res) => {
  await Notification.updateOne({ _id: oid(req.params.id), user: req.user!._id }, { $set: { readAt: new Date() } });
  res.json({ ok: true });
});

/* ───────────── Audit ───────────── */
auditRouter.get('/', requirePerm('audit:read'), async (req, res) => {
  const filter: Record<string, unknown> = { lab: req.lab!.id };
  if (str(req.query.entity)) filter.entity = req.query.entity;
  if (str(req.query.action)) filter.action = new RegExp(`^${escapeRegex(String(req.query.action))}`);
  if (str(req.query.q)) filter.summary = new RegExp(escapeRegex(String(req.query.q)), 'i');
  if (str(req.query.before)) filter.seq = { $lt: Number(req.query.before) };
  const limit = intParam(req.query.limit, 50, 200);
  const items = await AuditLog.find(filter).sort({ seq: -1 }).limit(limit + 1).lean();
  const more = items.length > limit;
  res.json({ items: items.slice(0, limit), nextBefore: more ? items[limit - 1].seq : null, entities: await AuditLog.distinct('entity', { lab: req.lab!.id }) });
});

/**
 * GET /audit/verify — walks the *entire* chain (all labs, it's one chain)
 * and recomputes every hash. Any edited or deleted row breaks the chain.
 */
auditRouter.get('/verify', requirePerm('audit:read'), async (_req, res) => {
  const started = Date.now();
  let prev = GENESIS;
  let checked = 0;
  let expectedSeq = 1;
  const cursor = AuditLog.find({}).sort({ seq: 1 }).lean().cursor();
  for await (const e of cursor) {
    if (e.seq !== expectedSeq) {
      return res.json({ ok: false, checked, brokenAt: expectedSeq, reason: `Entry #${expectedSeq} is missing (deleted?)`, ms: Date.now() - started });
    }
    if (e.prevHash !== prev) return res.json({ ok: false, checked, brokenAt: e.seq, reason: `Entry #${e.seq} does not link to #${e.seq - 1}`, ms: Date.now() - started });
    const h = hashEntry(prev, { ...e, actor: e.actor ?? undefined, lab: e.lab ?? undefined, entityId: e.entityId ?? undefined, summary: e.summary ?? undefined, createdAt: e.createdAt });
    if (h !== e.hash) return res.json({ ok: false, checked, brokenAt: e.seq, reason: `Entry #${e.seq} was modified after it was written`, ms: Date.now() - started });
    prev = e.hash;
    checked++;
    expectedSeq++;
  }
  res.json({ ok: true, checked, brokenAt: null, head: prev, ms: Date.now() - started });
});

/* ───────────── Global search (⌘K) ───────────── */
searchRouter.get('/', requirePerm('equipment:read'), async (req, res) => {
  const q = str(req.query.q)?.trim();
  if (!q || q.length < 2) return res.json({ groups: [] });
  const rx = new RegExp(escapeRegex(q), 'i');
  const lab = req.lab!.id;
  const [equipment, samples, items, projects, people] = await Promise.all([
    Equipment.find({ lab, deletedAt: null, $or: [{ name: rx }, { assetTag: rx }, { model: rx }, { manufacturer: rx }] }).select('name assetTag status').limit(6).lean(),
    Sample.find({ lab, $or: [{ code: rx }, { name: rx }, { type: rx }] }).select('code type status').limit(6).lean(),
    InventoryItem.find({ lab, deletedAt: null, $or: [{ name: rx }, { casNumber: rx }, { sku: rx }, { catalogNo: rx }] }).select('name casNumber sku quantity unit').limit(6).lean(),
    Project.find({ lab, $or: [{ name: rx }, { code: rx }] }).select('name code status').limit(4).lean(),
    can(req.lab!.role, 'users:read') ? User.find({ 'memberships.lab': lab, $or: [{ name: rx }, { email: rx }] }).select('name email title').limit(4).lean() : Promise.resolve([]),
  ]);
  res.json({
    groups: [
      { label: 'Instruments', items: equipment.map((e) => ({ id: e._id, title: e.name, meta: e.assetTag, status: e.status, href: `/equipment/${e._id}` })) },
      { label: 'Samples', items: samples.map((s) => ({ id: s._id, title: s.code, meta: s.type, status: s.status, href: `/samples/${s._id}` })) },
      { label: 'Inventory', items: items.map((i) => ({ id: i._id, title: i.name, meta: i.casNumber || i.sku, href: `/inventory/${i._id}` })) },
      { label: 'Projects', items: projects.map((p) => ({ id: p._id, title: p.name, meta: p.code, href: `/projects/${p._id}` })) },
      { label: 'People', items: people.map((u) => ({ id: u._id, title: u.name, meta: u.title || u.email, href: `/people/${u._id}` })) },
    ].filter((g) => g.items.length),
  });
});

/* ───────────── QR scan resolver: any printed code → entity ───────────── */
scanRouter.get('/:code', requirePerm('equipment:read'), async (req, res) => {
  const code = String(req.params.code).trim().toUpperCase();
  const lab = req.lab!.id;
  if (code.startsWith('LB-EQ-')) {
    const e = await Equipment.findOne({ lab, assetTag: code }).select('_id').lean();
    if (e) return res.json({ kind: 'equipment', id: e._id, href: `/equipment/${e._id}` });
  } else if (code.startsWith('LB-IN-')) {
    const i = await InventoryItem.findOne({ lab, sku: code }).select('_id').lean();
    if (i) return res.json({ kind: 'inventory', id: i._id, href: `/inventory/${i._id}` });
  } else if (/^LB-\d{4}-\d+$/.test(code)) {
    const s = await Sample.findOne({ lab, code }).select('_id').lean();
    if (s) return res.json({ kind: 'sample', id: s._id, href: `/samples/${s._id}` });
  } else if (code.startsWith('LOT:')) {
    const lot = await InventoryLot.findOne({ lab, _id: oid(code.slice(4).toLowerCase(), 'lot') }).select('item').lean();
    if (lot) return res.json({ kind: 'inventory', id: lot.item, href: `/inventory/${lot.item}` });
  }
  throw new AppError(404, 'NOT_FOUND', `Nothing in this lab matches “${code}”`);
});
