import { Router } from 'express';
import { z } from 'zod';
import { Lab, User, Booking, Certification } from '../models';
import { AppError, badRequest, notFound, parse } from '../lib/errors';
import { requirePerm } from '../middleware/auth';
import { ROLES, ROLE_LABEL, Role } from '../lib/permissions';
import { randomToken, sha256 } from '../lib/tokens';
import { enqueueEmail } from '../lib/queues';
import { env } from '../config/env';
import { audit } from '../lib/audit';
import { escapeRegex, oid, str } from '../lib/http';

export const usersRouter = Router();

/* GET /users — members of the current lab */
usersRouter.get('/', requirePerm('users:read', 'booking:approve', 'training:certify'), async (req, res) => {
  const q = str(req.query.q);
  const filter: Record<string, unknown> = { 'memberships.lab': req.lab!.id, deletedAt: null };
  if (q) filter.$or = [{ name: new RegExp(escapeRegex(q), 'i') }, { email: new RegExp(escapeRegex(q), 'i') }];
  const users = await User.find(filter).sort({ name: 1 }).lean();
  const certCounts = await Certification.aggregate([
    { $match: { lab: req.lab!.id, revokedAt: null, expiresAt: { $gt: new Date() } } },
    { $group: { _id: '$user', n: { $sum: 1 } } },
  ]);
  const certMap = new Map(certCounts.map((c) => [String(c._id), c.n as number]));
  res.json({
    items: users.map((u) => {
      const role = u.memberships.find((m) => String(m.lab) === String(req.lab!.id))!.role as Role;
      return {
        id: u._id,
        name: u.name,
        email: u.email,
        title: u.title,
        status: u.status,
        role,
        roleLabel: ROLE_LABEL[role],
        reliability: u.reliability,
        lastLoginAt: u.lastLoginAt,
        certifications: certMap.get(String(u._id)) ?? 0,
      };
    }),
  });
});

/* GET /users/:id — profile within the lab */
usersRouter.get('/:id', requirePerm('users:read'), async (req, res) => {
  const user = await User.findOne({ _id: oid(req.params.id), 'memberships.lab': req.lab!.id }).lean();
  if (!user) throw notFound('User');
  const [bookings, certs] = await Promise.all([
    Booking.find({ user: user._id, lab: req.lab!.id }).sort({ start: -1 }).limit(10).populate('equipment', 'name assetTag').lean(),
    Certification.find({ user: user._id, lab: req.lab!.id, revokedAt: null }).populate('equipment', 'name assetTag').lean(),
  ]);
  const role = user.memberships.find((m) => String(m.lab) === String(req.lab!.id))!.role as Role;
  res.json({ user: { id: user._id, name: user.name, email: user.email, title: user.title, status: user.status, role, roleLabel: ROLE_LABEL[role], reliability: user.reliability }, bookings, certifications: certs });
});

/* POST /users/invite */
usersRouter.post('/invite', requirePerm('users:invite'), async (req, res) => {
  const body = parse(
    z.object({ email: z.string().email(), name: z.string().min(2).max(80), role: z.enum(ROLES), title: z.string().max(120).optional() }),
    req.body,
  );
  if (body.role === 'admin' && req.lab!.role !== 'admin') throw new AppError(403, 'FORBIDDEN', 'Only administrators can invite administrators');
  const lab = await Lab.findById(req.lab!.id).lean();
  const email = body.email.toLowerCase();
  const existing = await User.findOne({ email });

  if (existing && existing.status !== 'invited') {
    // Already a Labo user: just add membership to this lab.
    if (existing.memberships.some((m) => String(m.lab) === String(req.lab!.id))) throw new AppError(409, 'ALREADY_MEMBER', 'This person is already a member of this lab');
    existing.memberships.push({ lab: req.lab!.id, role: body.role });
    await existing.save();
    audit(req, { action: 'user.add_member', entity: 'User', entityId: existing._id, summary: `Added ${existing.name} as ${ROLE_LABEL[body.role]}` });
    return res.status(201).json({ id: existing._id, added: true });
  }

  const token = randomToken(32);
  const user =
    existing ??
    new User({ email, name: body.name, title: body.title ?? '', status: 'invited', memberships: [{ lab: req.lab!.id, role: body.role }] });
  user.inviteTokenHash = sha256(token);
  user.inviteExpiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await user.save();

  enqueueEmail({
    to: email,
    subject: `You're invited to ${lab?.name} on Labo`,
    heading: `Join ${lab?.name}`,
    body: `${req.user!.name} invited you to join ${lab?.name} as ${ROLE_LABEL[body.role]}.\n\nLabo is where the lab books instruments, tracks reagents and keeps samples in order. The invitation is valid for 7 days.`,
    cta: { label: 'Accept invitation', url: `${env.PUBLIC_URL}/accept-invite?token=${token}` },
  });
  audit(req, { action: 'user.invite', entity: 'User', entityId: user._id, summary: `Invited ${email} as ${ROLE_LABEL[body.role]}` });
  // The link is returned so the demo works without opening the mail inbox.
  res.status(201).json({ id: user._id, inviteUrl: `${env.PUBLIC_URL}/accept-invite?token=${token}` });
});

/* PATCH /users/:id — change role / suspend / activate */
usersRouter.patch('/:id', requirePerm('users:manage'), async (req, res) => {
  const body = parse(z.object({ role: z.enum(ROLES).optional(), status: z.enum(['active', 'suspended']).optional() }), req.body);
  const user = await User.findOne({ _id: oid(req.params.id), 'memberships.lab': req.lab!.id });
  if (!user) throw notFound('User');
  if (String(user._id) === String(req.user!._id)) throw badRequest('You cannot change your own role or status');
  if (body.role === 'admin' && req.lab!.role !== 'admin') throw new AppError(403, 'FORBIDDEN', 'Only administrators can grant admin');

  const m = user.memberships.find((x) => String(x.lab) === String(req.lab!.id))!;
  const before = { role: m.role, status: user.status };
  if (body.role) m.role = body.role;
  if (body.status && user.status !== 'invited') user.status = body.status;
  await user.save();
  audit(req, { action: 'user.update', entity: 'User', entityId: user._id, summary: `Updated ${user.name}`, diff: { before, after: { role: m.role, status: user.status } } });
  res.json({ ok: true });
});
