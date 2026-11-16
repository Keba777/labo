import { Types } from 'mongoose';
import { z } from 'zod';
import { badRequest } from './errors';

export const objectId = z.string().refine((v) => Types.ObjectId.isValid(v), 'Invalid id');
export const optionalId = objectId.optional().or(z.literal('').transform(() => undefined));

export function oid(v: unknown, what = 'id'): Types.ObjectId {
  if (typeof v !== 'string' || !Types.ObjectId.isValid(v)) throw badRequest(`Invalid ${what}`);
  return new Types.ObjectId(v);
}

export const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function str(v: unknown): string | undefined {
  return typeof v === 'string' && v.length ? v : undefined;
}

export function intParam(v: unknown, def: number, max = 500) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return def;
  return Math.min(Math.floor(n), max);
}

export const pad = (n: number, w: number) => String(n).padStart(w, '0');

/** RFC 4180-ish CSV encoding. */
export function toCsv(rows: Record<string, unknown>[], columns: string[]) {
  const enc = (v: unknown) => {
    if (v === null || v === undefined) return '';
    const s = v instanceof Date ? v.toISOString() : String(v);
    // Prefix formula-like values so spreadsheets don't execute them (CSV injection).
    const safe = /^[=+\-@]/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return [columns.join(','), ...rows.map((r) => columns.map((c) => enc(r[c])).join(','))].join('\n');
}

/** Minimal CSV parser (quoted fields, commas, newlines). */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  const nonEmpty = rows.filter((r) => r.some((c) => c.trim() !== ''));
  if (nonEmpty.length < 2) return [];
  const header = nonEmpty[0].map((h) => h.trim().toLowerCase());
  return nonEmpty.slice(1).map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? '').trim()])));
}
