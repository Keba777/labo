import type { Request, Response, NextFunction } from 'express';
import { Types } from 'mongoose';
import { User } from '../models';
import { COOKIE, verifyAccess } from '../lib/tokens';
import { forbidden, unauthorized, badRequest } from '../lib/errors';
import { can, Role } from '../lib/permissions';

export interface AuthUser {
  _id: Types.ObjectId;
  name: string;
  email: string;
  isSuperAdmin: boolean;
  memberships: { lab: Types.ObjectId; role: Role }[];
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
      lab?: { id: Types.ObjectId; role: Role };
    }
  }
}

function tokenFrom(req: Request): string | undefined {
  const h = req.get('authorization');
  if (h?.startsWith('Bearer ')) return h.slice(7);
  return req.cookies?.[COOKIE.access];
}

/** Resolve the user's role in a lab. Super admins are admins everywhere. */
export function roleIn(user: AuthUser, labId: string): Role | undefined {
  if (user.isSuperAdmin) return 'admin';
  return user.memberships.find((m) => String(m.lab) === labId)?.role;
}

/**
 * Authenticate from the access token, then resolve lab context from the
 * `X-Lab-Id` header. The user is re-read every request so suspensions and
 * role changes take effect immediately (no stale claims in the JWT).
 */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const token = tokenFrom(req);
  if (!token) throw unauthorized();
  const claims = verifyAccess(token);
  if (!claims) throw unauthorized('Session expired');
  const user = await User.findById(claims.sub).select('name email isSuperAdmin memberships status').lean();
  if (!user || user.status !== 'active') throw unauthorized('Account is not active');
  req.user = user as unknown as AuthUser;

  const labId = req.get('x-lab-id');
  if (labId) {
    if (!Types.ObjectId.isValid(labId)) throw badRequest('Invalid lab id');
    const role = roleIn(req.user, labId);
    if (!role) throw forbidden('You are not a member of this lab');
    req.lab = { id: new Types.ObjectId(labId), role };
  }
  next();
}

/** Require a lab context and a permission inside it. */
export function requirePerm(...perms: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.lab) throw badRequest('Select a lab first (missing X-Lab-Id header)');
    const ok = perms.some((p) => can(req.lab!.role, p));
    if (!ok) throw forbidden();
    next();
  };
}

export const hasPerm = (req: Request, perm: string) => can(req.lab?.role, perm);
