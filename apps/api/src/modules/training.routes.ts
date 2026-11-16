import { Router } from 'express';
import { z } from 'zod';
import { Certification, Equipment, User } from '../models';
import { notFound, parse, conflict } from '../lib/errors';
import { requirePerm } from '../middleware/auth';
import { audit } from '../lib/audit';
import { notify } from '../lib/notify';
import { objectId, oid } from '../lib/http';
import { ROLE_LABEL, Role } from '../lib/permissions';

export const certificationsRouter = Router();

/**
 * GET /certifications/matrix — people × gated instruments.
 * Each cell: certified (with expiry), expiring (< 30 days), expired, or none.
 */
certificationsRouter.get('/matrix', requirePerm('training:read'), async (req, res) => {
  const [equipment, users, certs] = await Promise.all([
    Equipment.find({ lab: req.lab!.id, deletedAt: null, 'bookingRules.requiresCertification': true }).select('name assetTag category training').sort({ name: 1 }).lean(),
    User.find({ 'memberships.lab': req.lab!.id, status: 'active' }).select('name title memberships').sort({ name: 1 }).lean(),
    Certification.find({ lab: req.lab!.id, revokedAt: null }).populate('certifiedBy', 'name').lean(),
  ]);
  const latest = new Map<string, (typeof certs)[number]>();
  for (const c of certs) {
    const k = `${c.user}:${c.equipment}`;
    const prev = latest.get(k);
    if (!prev || prev.expiresAt < c.expiresAt) latest.set(k, c);
  }
  const now = Date.now();
  res.json({
    equipment,
    users: users.map((u) => {
      const role = u.memberships.find((m) => String(m.lab) === String(req.lab!.id))?.role as Role;
      return {
        id: u._id,
        name: u.name,
        title: u.title,
        role,
        roleLabel: ROLE_LABEL[role],
        cells: Object.fromEntries(
          equipment.map((e) => {
            const c = latest.get(`${u._id}:${e._id}`);
            if (!c) return [String(e._id), { state: 'none' }];
            const left = c.expiresAt.getTime() - now;
            const state = left < 0 ? 'expired' : left < 30 * 86_400_000 ? 'expiring' : 'certified';
            return [String(e._id), { state, id: c._id, expiresAt: c.expiresAt, certifiedAt: c.certifiedAt, by: (c.certifiedBy as unknown as { name?: string })?.name }];
          }),
        ),
      };
    }),
  });
});

/* POST /certifications — certify (or renew) a user on an instrument */
certificationsRouter.post('/', requirePerm('training:certify'), async (req, res) => {
  const body = parse(z.object({ user: objectId, equipment: objectId, note: z.string().max(300).optional() }), req.body);
  const [user, eq] = await Promise.all([
    User.findOne({ _id: body.user, 'memberships.lab': req.lab!.id }).lean(),
    Equipment.findOne({ _id: body.equipment, lab: req.lab!.id }).lean(),
  ]);
  if (!user) throw notFound('User');
  if (!eq) throw notFound('Instrument');
  // Renewal supersedes earlier certificates.
  await Certification.updateMany({ user: user._id, equipment: eq._id, revokedAt: null }, { $set: { revokedAt: new Date(), note: 'Superseded by renewal' } });
  const days = eq.training?.validityDays ?? 365;
  const cert = await Certification.create({
    lab: req.lab!.id,
    user: user._id,
    equipment: eq._id,
    certifiedBy: req.user!._id,
    expiresAt: new Date(Date.now() + days * 86_400_000),
    note: body.note,
  });
  audit(req, { action: 'certification.grant', entity: 'Certification', entityId: cert._id, summary: `Certified ${user.name} on ${eq.name} for ${days} days` });
  notify([user._id], {
    type: 'certification.granted',
    lab: req.lab!.id,
    title: `You're certified on ${eq.name}`,
    body: `Valid until ${cert.expiresAt.toDateString()}. You can book it now.`,
    link: `/equipment/${eq._id}`,
    tone: 'success',
    email: true,
  });
  res.status(201).json(cert);
});

/* POST /certifications/:id/revoke */
certificationsRouter.post('/:id/revoke', requirePerm('training:certify'), async (req, res) => {
  const { note } = parse(z.object({ note: z.string().max(300).optional() }), req.body ?? {});
  const cert = await Certification.findOne({ _id: oid(req.params.id), lab: req.lab!.id }).populate('user', 'name').populate('equipment', 'name');
  if (!cert) throw notFound('Certification');
  if (cert.revokedAt) throw conflict('ALREADY_REVOKED', 'Already revoked');
  cert.revokedAt = new Date();
  cert.note = note;
  await cert.save();
  const u = cert.user as unknown as { _id: string; name: string };
  const e = cert.equipment as unknown as { name: string };
  audit(req, { action: 'certification.revoke', entity: 'Certification', entityId: cert._id, summary: `Revoked ${u.name} on ${e.name}${note ? ` — ${note}` : ''}` });
  notify([u._id], { type: 'certification.revoked', lab: req.lab!.id, title: `Certification revoked: ${e.name}`, body: note ?? '', tone: 'danger' });
  res.json({ ok: true });
});
