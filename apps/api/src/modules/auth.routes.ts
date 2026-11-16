import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { hash as argonHash, verify as argonVerify } from '@node-rs/argon2';
import rateLimit from 'express-rate-limit';
import { Lab, Session, User } from '../models';
import { AppError, notFound, parse, unauthorized } from '../lib/errors';
import { authenticate } from '../middleware/auth';
import {
  COOKIE,
  REFRESH_TTL_MS,
  clearAuthCookies,
  randomToken,
  setAuthCookies,
  sha256,
  signAccess,
} from '../lib/tokens';
import { appendAudit } from '../lib/audit';
import { enqueueEmail } from '../lib/queues';
import { env } from '../config/env';
import { permsFor, Role, ROLE_LABEL } from '../lib/permissions';

export const authRouter = Router();

const password = z.string().min(8, 'Use at least 8 characters').max(128);

const loginLimiter = rateLimit({
  windowMs: 60_000,
  limit: env.NODE_ENV === 'test' ? 1000 : 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `${req.ip}:${String(req.body?.email ?? '').toLowerCase()}`,
  handler: (_req, res) =>
    res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many attempts. Wait a minute and try again.' } }),
});

export const hashPassword = (pw: string) => argonHash(pw, { memoryCost: 19456, timeCost: 2, parallelism: 1 });

async function issueSession(req: Request, res: Response, userId: string, family = randomToken(12)) {
  const refresh = randomToken(48);
  await Session.create({
    user: userId,
    tokenHash: sha256(refresh),
    family,
    userAgent: req.get('user-agent')?.slice(0, 200),
    ip: req.ip,
    expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
  });
  setAuthCookies(res, signAccess(userId), refresh);
}

/* POST /auth/login */
authRouter.post('/login', loginLimiter, async (req, res) => {
  const { email, password: pw } = parse(z.object({ email: z.string().email(), password: z.string().min(1) }), req.body);
  const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');
  // Always run a hash verify so response timing doesn't reveal whether the email exists.
  const ok = user?.passwordHash
    ? await argonVerify(user.passwordHash, pw)
    : (await argonVerify('$argon2id$v=19$m=19456,t=2,p=1$c29tZXNhbHRzb21lc2FsdA$Wk5bm0kNFzEXOPFzZcdLcnDdo8D7mBc0vyGEqYDB1Vg', pw).catch(() => false), false);
  if (!user || !ok) throw new AppError(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect');
  if (user.status === 'suspended') throw new AppError(403, 'SUSPENDED', 'This account has been suspended. Contact your lab manager.');
  if (user.status === 'invited') throw new AppError(403, 'INVITE_PENDING', 'Accept your email invitation first.');

  user.lastLoginAt = new Date();
  await user.save();
  await issueSession(req, res, String(user._id));
  appendAudit({ action: 'auth.login', entity: 'User', entityId: user._id, summary: `${user.name} signed in` }, { actor: user._id, actorName: user.name, ip: req.ip });
  res.json({ ok: true });
});

/* POST /auth/refresh — rotating refresh tokens with reuse detection */
authRouter.post('/refresh', async (req, res) => {
  const token: string | undefined = req.cookies?.[COOKIE.refresh];
  if (!token) throw unauthorized('No session');
  const session = await Session.findOne({ tokenHash: sha256(token) });
  if (!session || session.revokedAt || session.expiresAt < new Date()) {
    clearAuthCookies(res);
    throw unauthorized('Session ended');
  }
  if (session.replacedAt) {
    // A rotated token was presented again → it was stolen. Kill the whole family.
    await Session.updateMany({ family: session.family }, { $set: { revokedAt: new Date() } });
    clearAuthCookies(res);
    appendAudit({ action: 'auth.refresh_reuse', entity: 'User', entityId: session.user, summary: 'Refresh token reuse detected; all sessions in family revoked' });
    throw unauthorized('Session ended for security reasons. Please sign in again.');
  }
  const user = await User.findById(session.user).lean();
  if (!user || user.status !== 'active') {
    clearAuthCookies(res);
    throw unauthorized('Account is not active');
  }
  session.replacedAt = new Date();
  await session.save();
  await issueSession(req, res, String(user._id), session.family);
  res.json({ ok: true });
});

/* POST /auth/logout */
authRouter.post('/logout', async (req, res) => {
  const token: string | undefined = req.cookies?.[COOKIE.refresh];
  if (token) await Session.updateOne({ tokenHash: sha256(token) }, { $set: { revokedAt: new Date() } });
  clearAuthCookies(res);
  res.json({ ok: true });
});

/* GET /auth/me — user + labs + effective permissions per lab */
authRouter.get('/me', authenticate, async (req, res) => {
  const user = await User.findById(req.user!._id).lean();
  if (!user) throw unauthorized();
  const labIds = user.isSuperAdmin ? (await Lab.find().select('_id').lean()).map((l) => l._id) : user.memberships.map((m) => m.lab);
  const labs = await Lab.find({ _id: { $in: labIds } }).sort({ name: 1 }).lean();
  res.json({
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      title: user.title,
      phone: user.phone,
      isSuperAdmin: user.isSuperAdmin,
      reliability: user.reliability,
      notificationPrefs: user.notificationPrefs,
    },
    labs: labs.map((l) => {
      const role = (user.isSuperAdmin ? 'admin' : user.memberships.find((m) => String(m.lab) === String(l._id))!.role) as Role;
      return { id: l._id, name: l.name, code: l.code, department: l.department, coverImage: l.coverImage, role, roleLabel: ROLE_LABEL[role], permissions: permsFor(role) };
    }),
  });
});

/* PATCH /auth/me */
authRouter.patch('/me', authenticate, async (req, res) => {
  const body = parse(
    z.object({
      name: z.string().min(2).max(80).optional(),
      title: z.string().max(120).optional(),
      phone: z.string().max(40).optional(),
      notificationPrefs: z.object({ email: z.boolean() }).optional(),
    }),
    req.body,
  );
  await User.updateOne({ _id: req.user!._id }, { $set: body });
  res.json({ ok: true });
});

/* POST /auth/password */
authRouter.post('/password', authenticate, async (req, res) => {
  const body = parse(z.object({ current: z.string(), next: password }), req.body);
  const user = await User.findById(req.user!._id).select('+passwordHash');
  if (!user?.passwordHash || !(await argonVerify(user.passwordHash, body.current))) {
    throw new AppError(400, 'WRONG_PASSWORD', 'Current password is incorrect', { current: 'Incorrect password' });
  }
  user.passwordHash = await hashPassword(body.next);
  await user.save();
  // Revoke every other session.
  const token: string | undefined = req.cookies?.[COOKIE.refresh];
  await Session.updateMany({ user: user._id, tokenHash: { $ne: token ? sha256(token) : '' } }, { $set: { revokedAt: new Date() } });
  res.json({ ok: true });
});

/* GET /auth/sessions */
authRouter.get('/sessions', authenticate, async (req, res) => {
  const token: string | undefined = req.cookies?.[COOKIE.refresh];
  const current = token ? sha256(token) : '';
  const sessions = await Session.find({ user: req.user!._id, revokedAt: null, replacedAt: null, expiresAt: { $gt: new Date() } })
    .sort({ createdAt: -1 })
    .lean();
  res.json({
    items: sessions.map((s) => ({ id: s._id, userAgent: s.userAgent, ip: s.ip, createdAt: s.createdAt, current: s.tokenHash === current })),
  });
});

/* DELETE /auth/sessions/:id */
authRouter.delete('/sessions/:id', authenticate, async (req, res) => {
  const s = await Session.findOne({ _id: req.params.id, user: req.user!._id });
  if (!s) throw notFound('Session');
  await Session.updateMany({ family: s.family }, { $set: { revokedAt: new Date() } });
  res.json({ ok: true });
});

/* POST /auth/forgot — always 200 so emails can't be enumerated */
authRouter.post('/forgot', loginLimiter, async (req, res) => {
  const { email } = parse(z.object({ email: z.string().email() }), req.body);
  const user = await User.findOne({ email: email.toLowerCase(), status: 'active' });
  if (user) {
    const token = randomToken(32);
    await User.updateOne({ _id: user._id }, { $set: { resetTokenHash: sha256(token), resetExpiresAt: new Date(Date.now() + 60 * 60 * 1000) } });
    enqueueEmail({
      to: user.email,
      subject: 'Reset your Labo password',
      heading: 'Reset your password',
      body: `Hi ${user.name.split(' ')[0]},\n\nSomeone (hopefully you) asked to reset your Labo password. The link below works for one hour. If it wasn't you, you can ignore this email.`,
      cta: { label: 'Choose a new password', url: `${env.PUBLIC_URL}/reset-password?token=${token}` },
    });
  }
  res.json({ ok: true });
});

/* POST /auth/reset */
authRouter.post('/reset', async (req, res) => {
  const body = parse(z.object({ token: z.string().min(10), password }), req.body);
  const user = await User.findOne({ resetTokenHash: sha256(body.token), resetExpiresAt: { $gt: new Date() } });
  if (!user) throw new AppError(400, 'TOKEN_INVALID', 'This reset link is invalid or has expired');
  user.passwordHash = await hashPassword(body.password);
  user.resetTokenHash = undefined;
  user.resetExpiresAt = undefined;
  await user.save();
  await Session.updateMany({ user: user._id }, { $set: { revokedAt: new Date() } });
  res.json({ ok: true });
});

/* GET /auth/invite/:token — preview for the accept page */
authRouter.get('/invite/:token', async (req, res) => {
  const user = await User.findOne({ inviteTokenHash: sha256(req.params.token), inviteExpiresAt: { $gt: new Date() }, status: 'invited' }).lean();
  if (!user) throw new AppError(400, 'TOKEN_INVALID', 'This invitation is invalid or has expired');
  const m = user.memberships[0];
  const lab = m ? await Lab.findById(m.lab).lean() : null;
  res.json({ email: user.email, name: user.name, lab: lab?.name, role: m ? ROLE_LABEL[m.role as Role] : null });
});

/* POST /auth/accept-invite */
authRouter.post('/accept-invite', async (req, res) => {
  const body = parse(z.object({ token: z.string().min(10), name: z.string().min(2).max(80), password }), req.body);
  const user = await User.findOne({ inviteTokenHash: sha256(body.token), inviteExpiresAt: { $gt: new Date() }, status: 'invited' });
  if (!user) throw new AppError(400, 'TOKEN_INVALID', 'This invitation is invalid or has expired');
  user.name = body.name;
  user.passwordHash = await hashPassword(body.password);
  user.status = 'active';
  user.inviteTokenHash = undefined;
  user.inviteExpiresAt = undefined;
  user.lastLoginAt = new Date();
  await user.save();
  appendAudit({ action: 'user.accept_invite', entity: 'User', entityId: user._id, lab: user.memberships[0]?.lab, summary: `${user.name} joined` }, { actor: user._id, actorName: user.name });
  await issueSession(req, res, String(user._id));
  res.json({ ok: true });
});
