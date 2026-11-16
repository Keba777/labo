import { createHash, randomBytes } from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { Response, CookieOptions } from 'express';
import { env } from '../config/env';

export const ACCESS_TTL_SEC = 15 * 60;
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export const COOKIE = {
  access: 'labo_at',
  refresh: 'labo_rt',
  flag: 'labo_s', // non-sensitive "has session" flag so Next middleware can redirect
};

export function signAccess(userId: string) {
  return jwt.sign({ sub: userId }, env.JWT_ACCESS_SECRET, { expiresIn: ACCESS_TTL_SEC });
}

export function verifyAccess(token: string): { sub: string } | null {
  try {
    return jwt.verify(token, env.JWT_ACCESS_SECRET) as { sub: string };
  } catch {
    return null;
  }
}

export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

const base: CookieOptions = { httpOnly: true, sameSite: 'lax', secure: env.COOKIE_SECURE };

export function setAuthCookies(res: Response, access: string, refresh: string) {
  res.cookie(COOKIE.access, access, { ...base, path: '/', maxAge: ACCESS_TTL_SEC * 1000 });
  res.cookie(COOKIE.refresh, refresh, { ...base, path: '/api/v1/auth', maxAge: REFRESH_TTL_MS });
  res.cookie(COOKIE.flag, '1', { ...base, httpOnly: false, path: '/', maxAge: REFRESH_TTL_MS });
}

export function clearAuthCookies(res: Response) {
  res.clearCookie(COOKIE.access, { ...base, path: '/' });
  res.clearCookie(COOKIE.refresh, { ...base, path: '/api/v1/auth' });
  res.clearCookie(COOKIE.flag, { ...base, httpOnly: false, path: '/' });
}
