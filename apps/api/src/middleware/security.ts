import type { Request, Response, NextFunction } from 'express';
import { AppError } from '../lib/errors';

/**
 * CSRF defence in depth: cookies are SameSite=Lax, and every state-changing
 * request must carry a custom header — a cross-site <form> can't set one,
 * and cross-origin fetch with custom headers triggers a CORS preflight we reject.
 */
export function requireCsrfHeader(req: Request, _res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.get('x-requested-with') !== 'labo') {
    throw new AppError(403, 'CSRF', 'Missing X-Requested-With header');
  }
  next();
}

/** Strip Mongo operator keys ($gt, $where…) and dotted keys from the body (NoSQL injection). */
function clean(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(clean);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (k.startsWith('$') || k.includes('.')) continue;
      out[k] = clean(v);
    }
    return out;
  }
  return value;
}

export function sanitizeBody(req: Request, _res: Response, next: NextFunction) {
  if (req.body && typeof req.body === 'object') req.body = clean(req.body);
  next();
}
