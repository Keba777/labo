import { Router, Request } from 'express';
import { z } from 'zod';
import { Types, ClientSession } from 'mongoose';
import { CustodyEvent, Location, nextSeq, Project, Sample } from '../models';
import { SAMPLE_STATUS } from '../models/samples';
import { AppError, badRequest, conflict, notFound, parse } from '../lib/errors';
import { requirePerm } from '../middleware/auth';
import { audit } from '../lib/audit';
import { inTransaction } from '../lib/db';
import { escapeRegex, objectId, oid, optionalId, pad, parseCsv, str } from '../lib/http';
import { emitToLab } from '../lib/realtime';

export const samplesRouter = Router();

const ROWS = 'ABCDEFGHIJKL';
export const cellLabel = (row: number, col: number) => `${ROWS[row]}${col + 1}`;

async function sampleCode() {
  const n = await nextSeq(`sample-${new Date().getFullYear()}`);
  return `LB-${new Date().getFullYear()}-${pad(n, 6)}`;
}

async function getBox(req: Request, boxId: Types.ObjectId | string) {
  const box = await Location.findOne({ _id: boxId, lab: req.lab!.id, type: 'box' }).lean();
  if (!box) throw notFound('Box');
  return box;
}

/** Free cells in a box, in reading order (A1, A2 … I9). */
async function freeCells(box: { _id: Types.ObjectId; grid?: { rows?: number | null; cols?: number | null } | null }, session?: ClientSession) {
  const rows = box.grid?.rows ?? 9;
  const cols = box.grid?.cols ?? 9;
  const taken = await Sample.find({ box: box._id, status: { $in: ['stored', 'in_use'] } }).select('row col').session(session ?? null).lean();
  const used = new Set(taken.map((t) => `${t.row}:${t.col}`));
  const out: { row: number; col: number }[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (!used.has(`${r}:${c}`)) out.push({ row: r, col: c });
  return out;
}

const where = (box?: { path: string } | null, row?: number | null, col?: number | null) =>
  box ? `${box.path} · ${cellLabel(row ?? 0, col ?? 0)}` : 'Unplaced';

/* GET /samples */
samplesRouter.get('/', requirePerm('sample:read'), async (req, res) => {
  const filter: Record<string, unknown> = { lab: req.lab!.id };
  const q = str(req.query.q);
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ code: rx }, { name: rx }, { type: rx }, { source: rx }, { tags: rx }];
  }
  if (str(req.query.status)) filter.status = req.query.status;
  else filter.status = { $in: ['stored', 'in_use'] };
  if (req.query.status === 'all') delete filter.status;
  if (str(req.query.type)) filter.type = req.query.type;
  if (str(req.query.project)) filter.project = oid(req.query.project, 'project');
  if (str(req.query.box)) filter.box = oid(req.query.box, 'box');
  if (req.query.mine === '1') filter.owner = req.user!._id;
  const items = await Sample.find(filter)
    .sort({ createdAt: -1 })
    .limit(Math.min(Number(req.query.limit) || 300, 1000))
    .populate('box', 'name path')
    .populate('project', 'code name')
    .populate('owner', 'name')
    .lean();
  res.json({
    items: items.map((s) => ({ ...s, position: s.box ? cellLabel(s.row ?? 0, s.col ?? 0) : null })),
    types: await Sample.distinct('type', { lab: req.lab!.id }),
  });
});

/* GET /samples/:id — detail, custody chain and lineage */
samplesRouter.get('/:id', requirePerm('sample:read'), async (req, res) => {
  const s = await Sample.findOne({ _id: oid(req.params.id), lab: req.lab!.id })
    .populate('box', 'name path grid')
    .populate('project', 'code name')
    .populate('owner', 'name')
    .populate('collectedBy', 'name')
    .populate('parent', 'code type')
    .lean();
  if (!s) throw notFound('Sample');
  const [custody, children] = await Promise.all([
    CustodyEvent.find({ sample: s._id }).sort({ createdAt: -1 }).populate('user', 'name').lean(),
    Sample.find({ parent: s._id }).select('code type status volume unit box row col').populate('box', 'path').lean(),
  ]);
  res.json({ ...s, position: s.box ? cellLabel(s.row ?? 0, s.col ?? 0) : null, custody, children: children.map((c) => ({ ...c, position: c.box ? cellLabel(c.row ?? 0, c.col ?? 0) : null })) });
});

const createSchema = z.object({
  type: z.string().min(2).max(60),
  name: z.string().max(120).optional(),
  source: z.string().max(200).optional(),
  project: optionalId,
  collectedAt: z.coerce.date().optional(),
  volume: z.number().positive().optional(),
  unit: z.string().max(12).optional(),
  box: optionalId,
  row: z.number().int().min(0).max(11).optional(),
  col: z.number().int().min(0).max(11).optional(),
  notes: z.string().max(2000).optional(),
  tags: z.array(z.string().max(30)).max(10).optional(),
});

/* POST /samples */
samplesRouter.post('/', requirePerm('sample:write'), async (req, res) => {
  const body = parse(createSchema, req.body);
  if (body.project && !(await Project.exists({ _id: body.project, lab: req.lab!.id }))) throw notFound('Project');
  let box = null;
  if (body.box) {
    box = await getBox(req, body.box);
    if (body.row === undefined || body.col === undefined) {
      const [first] = await freeCells(box);
      if (!first) throw conflict('BOX_FULL', `${box.name} is full`);
      body.row = first.row;
      body.col = first.col;
    }
    if (body.row >= (box.grid?.rows ?? 9) || body.col >= (box.grid?.cols ?? 9)) throw badRequest('Position is outside the box');
  }
  const code = await sampleCode();
  const s = await Sample.create({ ...body, code, lab: req.lab!.id, owner: req.user!._id, collectedBy: req.user!._id });
  await CustodyEvent.create({ sample: s._id, action: 'registered', to: where(box, s.row, s.col), user: req.user!._id });
  audit(req, { action: 'sample.register', entity: 'Sample', entityId: s._id, summary: `Registered ${code} (${s.type})` });
  if (box) emitToLab(req.lab!.id, 'box:changed', { box: box._id });
  res.status(201).json(s);
});

/* POST /samples/:id/move — to another cell or box; the unique index guards the target */
samplesRouter.post('/:id/move', requirePerm('sample:write'), async (req, res) => {
  const body = parse(z.object({ box: objectId.nullable(), row: z.number().int().min(0).max(11).optional(), col: z.number().int().min(0).max(11).optional(), note: z.string().max(300).optional() }), req.body);
  const s = await Sample.findOne({ _id: oid(req.params.id), lab: req.lab!.id }).populate('box', 'path');
  if (!s) throw notFound('Sample');
  if (!['stored', 'in_use'].includes(s.status)) throw conflict('NOT_MOVABLE', `A ${s.status} sample cannot be moved`);
  const from = where(s.box as unknown as { path: string } | null, s.row, s.col);
  let target = null;
  if (body.box) {
    target = await getBox(req, body.box);
    if (body.row === undefined || body.col === undefined) {
      const [first] = await freeCells(target);
      if (!first) throw conflict('BOX_FULL', `${target.name} is full`);
      body.row = first.row;
      body.col = first.col;
    }
    if (body.row >= (target.grid?.rows ?? 9) || body.col >= (target.grid?.cols ?? 9)) throw badRequest('Position is outside the box');
  }
  const oldBox = (s.box as unknown as { _id: Types.ObjectId } | null)?._id;
  try {
    await Sample.updateOne({ _id: s._id }, target ? { $set: { box: target._id, row: body.row, col: body.col } } : { $unset: { box: 1, row: 1, col: 1 } });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) throw conflict('CELL_OCCUPIED', `${cellLabel(body.row!, body.col!)} is already occupied`);
    throw err;
  }
  const to = where(target, body.row, body.col);
  await CustodyEvent.create({ sample: s._id, action: 'moved', from, to, user: req.user!._id, note: body.note });
  audit(req, { action: 'sample.move', entity: 'Sample', entityId: s._id, summary: `Moved ${s.code}: ${from} → ${to}` });
  for (const b of [oldBox, target?._id]) if (b) emitToLab(req.lab!.id, 'box:changed', { box: b });
  res.json({ ok: true, to });
});

/* POST /samples/:id/aliquot — split into N children in the same box */
samplesRouter.post('/:id/aliquot', requirePerm('sample:write'), async (req, res) => {
  const body = parse(z.object({ count: z.number().int().min(1).max(24), volume: z.number().positive() }), req.body);
  const parent = await Sample.findOne({ _id: oid(req.params.id), lab: req.lab!.id });
  if (!parent) throw notFound('Sample');
  if (!['stored', 'in_use'].includes(parent.status)) throw conflict('NOT_AVAILABLE', `Cannot aliquot a ${parent.status} sample`);
  const needed = body.count * body.volume;
  if (parent.volume !== undefined && parent.volume !== null && needed > parent.volume) {
    throw new AppError(409, 'INSUFFICIENT_VOLUME', `Needs ${needed} ${parent.unit}; only ${parent.volume} ${parent.unit} available`);
  }
  const box = parent.box ? await Location.findById(parent.box).lean() : null;

  const children = await inTransaction(async (session) => {
    const cells = box ? await freeCells(box, session) : [];
    const docs = [];
    for (let i = 0; i < body.count; i++) {
      const cell = cells[i];
      docs.push({
        lab: parent.lab,
        code: await sampleCode(),
        name: parent.name ? `${parent.name} · aliquot ${i + 1}` : '',
        type: parent.type,
        source: parent.source,
        project: parent.project,
        collectedAt: parent.collectedAt,
        owner: req.user!._id,
        volume: body.volume,
        unit: parent.unit,
        parent: parent._id,
        ...(cell && box ? { box: box._id, row: cell.row, col: cell.col } : {}),
      });
    }
    const created = await Sample.insertMany(docs, { session });
    const remaining = parent.volume != null ? Math.round((parent.volume - needed) * 1000) / 1000 : undefined;
    await Sample.updateOne({ _id: parent._id }, { $set: { ...(remaining !== undefined ? { volume: remaining } : {}), ...(remaining === 0 ? { status: 'depleted' } : {}) } }, { session });
    await CustodyEvent.insertMany(
      [
        { sample: parent._id, action: 'aliquoted', note: `${body.count} × ${body.volume} ${parent.unit} → ${created.map((c) => c.code).join(', ')}`, user: req.user!._id },
        ...created.map((c) => ({ sample: c._id, action: 'registered', from: parent.code, to: where(box, c.row, c.col), user: req.user!._id, note: `Aliquot of ${parent.code}` })),
      ],
      { session },
    );
    return created;
  });
  audit(req, { action: 'sample.aliquot', entity: 'Sample', entityId: parent._id, summary: `Aliquoted ${parent.code} into ${children.length}` });
  if (box) emitToLab(req.lab!.id, 'box:changed', { box: box._id });
  res.status(201).json({ items: children });
});

/* POST /samples/:id/status */
samplesRouter.post('/:id/status', requirePerm('sample:write'), async (req, res) => {
  const body = parse(z.object({ status: z.enum(SAMPLE_STATUS), note: z.string().max(300).optional() }), req.body);
  const s = await Sample.findOne({ _id: oid(req.params.id), lab: req.lab!.id }).populate('box', 'path');
  if (!s) throw notFound('Sample');
  if (['disposed', 'shipped'].includes(s.status)) throw conflict('FINAL_STATE', `Sample is already ${s.status}`);
  if (body.status === 'disposed' && !body.note) throw new AppError(422, 'VALIDATION_FAILED', 'A disposal reason is required', { note: 'Required' });
  const from = where(s.box as unknown as { path: string } | null, s.row, s.col);
  const leaving = ['disposed', 'shipped', 'depleted'].includes(body.status);
  const oldBox = (s.box as unknown as { _id: Types.ObjectId } | null)?._id;
  await Sample.updateOne({ _id: s._id }, leaving ? { $set: { status: body.status }, $unset: { box: 1, row: 1, col: 1 } } : { $set: { status: body.status } });
  const action = body.status === 'disposed' ? 'disposed' : body.status === 'in_use' ? 'checked_out' : body.status === 'stored' ? 'returned' : 'updated';
  await CustodyEvent.create({ sample: s._id, action, from, to: leaving ? body.status : from, user: req.user!._id, note: body.note });
  audit(req, { action: `sample.${body.status}`, entity: 'Sample', entityId: s._id, summary: `${s.code} → ${body.status}${body.note ? ` (${body.note})` : ''}` });
  if (oldBox) emitToLab(req.lab!.id, 'box:changed', { box: oldBox });
  res.json({ ok: true });
});

/* POST /samples/import — CSV: type,name,source,volume,unit,collected_at,tags */
samplesRouter.post('/import', requirePerm('sample:write'), async (req, res) => {
  const body = parse(z.object({ csv: z.string().min(5).max(500_000), box: optionalId, project: optionalId }), req.body);
  const rows = parseCsv(body.csv);
  if (!rows.length) throw badRequest('CSV has no data rows. First line must be a header: type,name,source,volume,unit,collected_at,tags');
  if (rows.length > 500) throw badRequest('Import at most 500 rows at a time');
  const errors: { line: number; message: string }[] = [];
  rows.forEach((r, i) => {
    if (!r.type) errors.push({ line: i + 2, message: 'type is required' });
    if (r.volume && isNaN(Number(r.volume))) errors.push({ line: i + 2, message: 'volume must be a number' });
    if (r.collected_at && isNaN(Date.parse(r.collected_at))) errors.push({ line: i + 2, message: 'collected_at must be a date (YYYY-MM-DD)' });
  });
  if (errors.length) throw new AppError(422, 'CSV_INVALID', `${errors.length} row(s) have problems`, errors.slice(0, 20));

  const box = body.box ? await getBox(req, body.box) : null;
  const created = await inTransaction(async (session) => {
    const cells = box ? await freeCells(box, session) : [];
    if (box && cells.length < rows.length) throw conflict('BOX_FULL', `${box.name} has ${cells.length} free cells but the file has ${rows.length} samples`);
    const docs = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      docs.push({
        lab: req.lab!.id,
        code: await sampleCode(),
        type: r.type,
        name: r.name ?? '',
        source: r.source ?? '',
        volume: r.volume ? Number(r.volume) : undefined,
        unit: r.unit || 'µL',
        collectedAt: r.collected_at ? new Date(r.collected_at) : undefined,
        tags: r.tags ? r.tags.split(/[;|]/).map((t) => t.trim()).filter(Boolean) : [],
        project: body.project,
        owner: req.user!._id,
        collectedBy: req.user!._id,
        ...(box ? { box: box._id, row: cells[i].row, col: cells[i].col } : {}),
      });
    }
    const out = await Sample.insertMany(docs, { session });
    await CustodyEvent.insertMany(out.map((s) => ({ sample: s._id, action: 'registered', to: where(box, s.row, s.col), user: req.user!._id, note: 'CSV import' })), { session });
    return out;
  });
  audit(req, { action: 'sample.import', entity: 'Sample', summary: `Imported ${created.length} samples${box ? ` into ${box.path}` : ''}` });
  if (box) emitToLab(req.lab!.id, 'box:changed', { box: box._id });
  res.status(201).json({ count: created.length, codes: created.map((c) => c.code) });
});
