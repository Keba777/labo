import { Types } from 'mongoose';
import { Notification, User } from '../models';
import { emitToUser } from './realtime';
import { enqueueEmail } from './queues';
import { env } from '../config/env';
import { logger } from './logger';

export interface NotifyInput {
  type: string;
  title: string;
  body?: string;
  link?: string;
  tone?: 'info' | 'success' | 'warning' | 'danger';
  lab?: unknown;
  dedupeKey?: string; // same key for the same user is only delivered once
  email?: boolean;
}

/** Create in-app notifications (+ realtime push, + optional email) for users. */
export async function notify(userIds: unknown[], input: NotifyInput) {
  const ids = Array.from(new Set(userIds.filter(Boolean).map(String)));
  for (const id of ids) {
    try {
      const n = await Notification.create({
        user: new Types.ObjectId(id),
        lab: input.lab,
        type: input.type,
        title: input.title,
        body: input.body ?? '',
        link: input.link ?? '',
        tone: input.tone ?? 'info',
        dedupeKey: input.dedupeKey,
      });
      emitToUser(id, 'notification', n.toJSON());
      if (input.email) {
        const u = await User.findById(id).lean();
        if (u && u.notificationPrefs?.email !== false && u.status === 'active') {
          enqueueEmail({
            to: u.email,
            subject: input.title,
            heading: input.title,
            body: input.body ?? '',
            cta: input.link ? { label: 'Open in Labo', url: env.PUBLIC_URL + input.link } : undefined,
          });
        }
      }
    } catch (err: unknown) {
      if ((err as { code?: number }).code === 11000) continue; // deduped
      logger.error({ err }, 'notify failed');
    }
  }
}

/** Users in a lab holding one of the given roles (super admins included). */
export async function labUsersWithRoles(labId: unknown, roles: string[]) {
  const users = await User.find({
    status: 'active',
    $or: [{ memberships: { $elemMatch: { lab: labId, role: { $in: roles } } } }],
  })
    .select('_id')
    .lean();
  return users.map((u) => u._id);
}
