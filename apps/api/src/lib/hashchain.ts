import { createHash } from 'node:crypto';

export const GENESIS = '0'.repeat(64);

/** Deterministic JSON: keys sorted at every level so the hash is reproducible. */
export function stableStringify(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (typeof value === 'object') {
    const v = value as Record<string, unknown>;
    if (typeof (v as { toHexString?: unknown }).toHexString === 'function') {
      return JSON.stringify(String(v));
    }
    return `{${Object.keys(v)
      .filter((k) => v[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stableStringify(v[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

export interface ChainPayload {
  seq: number;
  actor?: unknown;
  action: string;
  entity: string;
  entityId?: string;
  lab?: unknown;
  summary?: string;
  diff?: unknown;
  createdAt: Date;
}

export function hashEntry(prevHash: string, p: ChainPayload): string {
  return createHash('sha256')
    .update(prevHash)
    .update(
      stableStringify({
        seq: p.seq,
        actor: p.actor ? String(p.actor) : null,
        action: p.action,
        entity: p.entity,
        entityId: p.entityId ?? null,
        lab: p.lab ? String(p.lab) : null,
        summary: p.summary ?? null,
        diff: p.diff ?? null,
        createdAt: p.createdAt,
      }),
    )
    .digest('hex');
}

/** Verify an ordered list of entries. Returns the first broken seq, if any. */
export function verifyChain(entries: (ChainPayload & { prevHash: string; hash: string })[], startPrev = GENESIS) {
  let prev = startPrev;
  for (const e of entries) {
    if (e.prevHash !== prev) return { ok: false, brokenAt: e.seq, reason: 'prevHash does not link to previous entry' };
    const h = hashEntry(prev, e);
    if (h !== e.hash) return { ok: false, brokenAt: e.seq, reason: 'entry content was modified' };
    prev = e.hash;
  }
  return { ok: true as const, brokenAt: null, reason: null };
}
