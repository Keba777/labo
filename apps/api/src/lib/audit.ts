import type { Request } from 'express';
import { AuditLog } from '../models';
import { GENESIS, hashEntry } from './hashchain';
import { logger } from './logger';

interface AuditInput {
  action: string;
  entity: string;
  entityId?: unknown;
  lab?: unknown;
  summary?: string;
  diff?: unknown;
}

/**
 * Append to the hash-chained audit log.
 * `seq` has a unique index: if two writers race for the same seq, one gets
 * a duplicate-key error and retries on top of the new head. No locks needed,
 * and it is safe across multiple API/worker processes.
 */
export async function appendAudit(
  input: AuditInput,
  ctx: { actor?: unknown; actorName?: string; ip?: string; userAgent?: string } = {},
) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const head = await AuditLog.findOne({}, { seq: 1, hash: 1 }).sort({ seq: -1 }).lean();
    const seq = (head?.seq ?? 0) + 1;
    const prevHash = head?.hash ?? GENESIS;
    const createdAt = new Date();
    const payload = {
      seq,
      actor: ctx.actor,
      action: input.action,
      entity: input.entity,
      entityId: input.entityId ? String(input.entityId) : undefined,
      lab: input.lab,
      summary: input.summary,
      diff: input.diff,
      createdAt,
    };
    const hash = hashEntry(prevHash, payload);
    try {
      await AuditLog.create({ ...payload, actorName: ctx.actorName, ip: ctx.ip, userAgent: ctx.userAgent, prevHash, hash });
      return;
    } catch (err: unknown) {
      if ((err as { code?: number }).code === 11000) continue; // lost the race — retry on new head
      throw err;
    }
  }
  logger.error({ input }, 'audit append failed after retries');
}

/** Convenience wrapper that pulls actor/ip/ua from the request. Never throws into the request. */
export function audit(req: Request, input: AuditInput) {
  return appendAudit(
    { lab: req.lab?.id, ...input },
    {
      actor: req.user?._id,
      actorName: req.user?.name,
      ip: req.ip,
      userAgent: req.get('user-agent')?.slice(0, 200),
    },
  ).catch((err) => logger.error({ err }, 'audit write failed'));
}

/** Small shallow diff for audit entries: only keys that changed. */
export function diffOf(before: Record<string, unknown>, after: Record<string, unknown>) {
  const out: Record<string, { from: unknown; to: unknown }> = {};
  for (const k of Object.keys(after)) {
    const a = before[k];
    const b = after[k];
    if (JSON.stringify(a) !== JSON.stringify(b)) out[k] = { from: a ?? null, to: b ?? null };
  }
  return out;
}
