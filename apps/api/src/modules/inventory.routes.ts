import { Router } from 'express';
import { z } from 'zod';
import { Types } from 'mongoose';
import { InventoryItem, InventoryLot, Location, nextSeq, StockMovement } from '../models';
import { GHS, INCOMPATIBLE, STORAGE_CLASS } from '../models/inventory';
import { AppError, notFound, parse } from '../lib/errors';
import { requirePerm } from '../middleware/auth';
import { audit } from '../lib/audit';
import { inTransaction } from '../lib/db';
import { labUsersWithRoles, notify } from '../lib/notify';
import { escapeRegex, objectId, oid, optionalId, pad, str } from '../lib/http';

export const inventoryRouter = Router();

const itemSchema = z.object({
  name: z.string().min(2).max(160),
  category: z.enum(['chemical', 'reagent', 'consumable', 'biological', 'kit']),
  casNumber: z
    .string()
    .regex(/^(\d{2,7}-\d{2}-\d)?$/, 'CAS format is 1234-56-7')
    .optional(),
  catalogNo: z.string().max(60).optional(),
  supplier: z.string().max(120).optional(),
  unit: z.string().min(1).max(12),
  unitCost: z.number().min(0).optional(),
  hazards: z.array(z.enum(GHS)).optional(),
  storageClass: z.enum(STORAGE_CLASS).optional(),
  storageNote: z.string().max(300).optional(),
  reorderLevel: z.number().min(0).optional(),
});

/** Recompute an item's quantity from its active lots (lots are maintained via the ledger). */
async function recompute(itemId: Types.ObjectId, session?: import('mongoose').ClientSession) {
  const [agg] = await InventoryLot.aggregate([{ $match: { item: itemId, status: 'active' } }, { $group: { _id: null, q: { $sum: '$quantity' } } }]).session(session ?? null);
  const quantity = Math.round((agg?.q ?? 0) * 1000) / 1000;
  await InventoryItem.updateOne({ _id: itemId }, { $set: { quantity } }, { session });
  return quantity;
}

async function lowStockCheck(labId: Types.ObjectId, itemId: Types.ObjectId) {
  const item = await InventoryItem.findById(itemId).lean();
  if (!item || !item.reorderLevel || item.quantity > item.reorderLevel) return;
  const managers = await labUsersWithRoles(labId, ['manager', 'technician']);
  notify(managers, {
    type: 'inventory.low',
    lab: labId,
    title: `Low stock: ${item.name}`,
    body: `${item.quantity} ${item.unit} left (reorder level ${item.reorderLevel} ${item.unit})`,
    link: `/inventory/${item._id}`,
    tone: 'warning',
    dedupeKey: `low:${item._id}:${new Date().toISOString().slice(0, 10)}`,
  });
}

/* GET /inventory?q&category&filter=low|expiring|hazardous */
inventoryRouter.get('/', requirePerm('inventory:read'), async (req, res) => {
  const filter: Record<string, unknown> = { lab: req.lab!.id, deletedAt: null };
  const q = str(req.query.q);
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ name: rx }, { casNumber: rx }, { catalogNo: rx }, { sku: rx }, { supplier: rx }];
  }
  if (str(req.query.category)) filter.category = req.query.category;
  if (req.query.filter === 'low') filter.$expr = { $and: [{ $gt: ['$reorderLevel', 0] }, { $lte: ['$quantity', '$reorderLevel'] }] };
  if (req.query.filter === 'hazardous') filter['hazards.0'] = { $exists: true };

  const items = await InventoryItem.find(filter).sort({ name: 1 }).lean();
  const soon = new Date(Date.now() + 90 * 86_400_000);
  const lots = await InventoryLot.aggregate([
    { $match: { lab: req.lab!.id, status: 'active', quantity: { $gt: 0 } } },
    { $group: { _id: '$item', lots: { $sum: 1 }, nextExpiry: { $min: '$expiresAt' } } },
  ]);
  const lotMap = new Map(lots.map((l) => [String(l._id), l]));
  let out = items.map((i) => {
    const l = lotMap.get(String(i._id));
    return { ...i, lots: l?.lots ?? 0, nextExpiry: l?.nextExpiry ?? null, low: i.reorderLevel > 0 && i.quantity <= i.reorderLevel };
  });
  if (req.query.filter === 'expiring') out = out.filter((i) => i.nextExpiry && i.nextExpiry < soon);
  res.json({ items: out });
});

/* GET /inventory/expiring?days=90 — lot level */
inventoryRouter.get('/expiring', requirePerm('inventory:read'), async (req, res) => {
  const days = Math.min(Number(req.query.days) || 90, 365);
  const lots = await InventoryLot.find({ lab: req.lab!.id, status: 'active', quantity: { $gt: 0 }, expiresAt: { $lte: new Date(Date.now() + days * 86_400_000) } })
    .sort({ expiresAt: 1 })
    .populate('item', 'name unit hazards sku')
    .populate('location', 'path')
    .lean();
  res.json({ items: lots });
});

/* GET /inventory/:id */
inventoryRouter.get('/:id', requirePerm('inventory:read'), async (req, res) => {
  const item = await InventoryItem.findOne({ _id: oid(req.params.id), lab: req.lab!.id, deletedAt: null }).lean();
  if (!item) throw notFound('Item');
  const [lots, movements] = await Promise.all([
    InventoryLot.find({ item: item._id }).sort({ status: 1, expiresAt: 1 }).populate('location', 'name path').lean(),
    StockMovement.find({ item: item._id }).sort({ createdAt: -1 }).limit(60).populate('user', 'name').populate('project', 'code').populate('lot', 'lotNumber').lean(),
  ]);

  // Incompatible-storage warnings: other chemicals sharing a storage unit.
  const warnings: string[] = [];
  const locIds = lots.filter((l) => l.status === 'active' && l.location).map((l) => (l.location as unknown as { _id: Types.ObjectId })._id);
  if (locIds.length) {
    const neighbours = await InventoryLot.find({ location: { $in: locIds }, status: 'active', item: { $ne: item._id } }).populate('item', 'name storageClass').populate('location', 'path').lean();
    for (const n of neighbours) {
      const other = n.item as unknown as { name: string; storageClass: string };
      const bad = INCOMPATIBLE.some(([a, b]) => (a === item.storageClass && b === other.storageClass) || (b === item.storageClass && a === other.storageClass));
      if (bad) warnings.push(`Stored with ${other.name} (${other.storageClass}) in ${(n.location as unknown as { path: string }).path}: ${item.storageClass} and ${other.storageClass} must be segregated.`);
    }
  }

  // 12-week consumption series for the chart.
  const since = new Date(Date.now() - 84 * 86_400_000);
  const series = await StockMovement.aggregate([
    { $match: { item: item._id, type: 'consume', createdAt: { $gte: since } } },
    { $group: { _id: { $dateTrunc: { date: '$createdAt', unit: 'week' } }, used: { $sum: { $abs: '$quantity' } } } },
    { $sort: { _id: 1 } },
  ]);
  res.json({ ...item, lots, movements, warnings: Array.from(new Set(warnings)), consumption: series.map((s) => ({ week: s._id, used: s.used })) });
});

/* POST /inventory */
inventoryRouter.post('/', requirePerm('inventory:write'), async (req, res) => {
  const body = parse(itemSchema, req.body);
  const n = await nextSeq('inventory');
  const item = await InventoryItem.create({ ...body, lab: req.lab!.id, sku: `LB-IN-${pad(n, 4)}` });
  audit(req, { action: 'inventory.create', entity: 'InventoryItem', entityId: item._id, summary: `Added ${item.name}` });
  res.status(201).json(item);
});

/* PATCH /inventory/:id */
inventoryRouter.patch('/:id', requirePerm('inventory:write'), async (req, res) => {
  const body = parse(itemSchema.partial(), req.body);
  const item = await InventoryItem.findOneAndUpdate({ _id: oid(req.params.id), lab: req.lab!.id }, { $set: body }, { new: true });
  if (!item) throw notFound('Item');
  audit(req, { action: 'inventory.update', entity: 'InventoryItem', entityId: item._id, summary: `Updated ${item.name}`, diff: body });
  res.json(item);
});

/* POST /inventory/:id/receive — new lot + ledger entry */
inventoryRouter.post('/:id/receive', requirePerm('inventory:write'), async (req, res) => {
  const body = parse(
    z.object({ lotNumber: z.string().min(1).max(60), quantity: z.number().positive(), expiresAt: z.coerce.date().optional(), location: optionalId, note: z.string().max(300).optional() }),
    req.body,
  );
  const item = await InventoryItem.findOne({ _id: oid(req.params.id), lab: req.lab!.id, deletedAt: null });
  if (!item) throw notFound('Item');
  if (body.location && !(await Location.exists({ _id: body.location, lab: req.lab!.id }))) throw notFound('Location');

  const lot = await inTransaction(async (session) => {
    const [lot] = await InventoryLot.create(
      [{ lab: req.lab!.id, item: item._id, lotNumber: body.lotNumber, quantity: body.quantity, initialQuantity: body.quantity, expiresAt: body.expiresAt, location: body.location }],
      { session },
    );
    await StockMovement.create([{ lab: req.lab!.id, item: item._id, lot: lot._id, type: 'receive', quantity: body.quantity, balanceAfter: body.quantity, user: req.user!._id, note: body.note ?? '' }], { session });
    await recompute(item._id, session);
    return lot;
  });
  audit(req, { action: 'inventory.receive', entity: 'InventoryItem', entityId: item._id, summary: `Received ${body.quantity} ${item.unit} of ${item.name} (lot ${body.lotNumber})` });
  res.status(201).json(lot);
});

/* POST /inventory/movements — consume / dispose / adjust a lot */
inventoryRouter.post('/movements', requirePerm('inventory:consume', 'inventory:write'), async (req, res) => {
  const body = parse(
    z.object({
      lot: objectId,
      type: z.enum(['consume', 'dispose', 'adjust']),
      quantity: z.number().positive(), // for adjust: the new counted balance
      project: optionalId,
      note: z.string().max(300).optional(),
    }),
    req.body,
  );
  if (body.type !== 'consume' && !req.lab!.role.match(/admin|manager|technician/)) {
    throw new AppError(403, 'FORBIDDEN', 'Only technicians and managers can dispose or adjust stock');
  }
  const lot = await InventoryLot.findOne({ _id: body.lot, lab: req.lab!.id }).populate('item', 'name unit');
  if (!lot) throw notFound('Lot');
  if (lot.status !== 'active') throw new AppError(409, 'LOT_CLOSED', `This lot is ${lot.status}`);
  if (body.type === 'adjust' && !body.note) throw new AppError(422, 'VALIDATION_FAILED', 'A reason is required for adjustments', { note: 'Explain the adjustment' });
  const item = lot.item as unknown as { _id: Types.ObjectId; name: string; unit: string };

  const result = await inTransaction(async (session) => {
    let delta: number;
    if (body.type === 'adjust') delta = body.quantity - lot.quantity;
    else if (body.type === 'dispose') delta = -lot.quantity;
    else delta = -body.quantity;

    // Conditional update: never let a concurrent consume drive a lot negative.
    const updated = await InventoryLot.findOneAndUpdate(
      { _id: lot._id, status: 'active', quantity: { $gte: -delta } },
      { $inc: { quantity: delta }, ...(lot.openedAt ? {} : { $set: { openedAt: new Date() } }) },
      { new: true, session },
    );
    if (!updated) throw new AppError(409, 'INSUFFICIENT_STOCK', `Only ${lot.quantity} ${item.unit} left in lot ${lot.lotNumber}`);
    const balance = Math.round(updated.quantity * 1000) / 1000;
    if (balance <= 0 || body.type === 'dispose') {
      updated.status = body.type === 'dispose' ? 'disposed' : 'empty';
      await updated.save({ session });
    }
    await StockMovement.create(
      [{ lab: req.lab!.id, item: item._id, lot: lot._id, type: body.type, quantity: delta, balanceAfter: balance, user: req.user!._id, project: body.project, note: body.note ?? '' }],
      { session },
    );
    const total = await recompute(item._id, session);
    return { balance, total, delta };
  });

  audit(req, { action: `inventory.${body.type}`, entity: 'InventoryItem', entityId: item._id, summary: `${body.type} ${Math.abs(result.delta)} ${item.unit} of ${item.name} (lot ${lot.lotNumber})` });
  lowStockCheck(req.lab!.id, item._id).catch(() => undefined);
  res.status(201).json(result);
});
