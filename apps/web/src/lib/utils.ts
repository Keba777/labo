import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { format, formatDistanceToNowStrict, isToday, isTomorrow, isYesterday } from 'date-fns';

export const cn = (...v: ClassValue[]) => twMerge(clsx(v));

export const initials = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');

export const d = (v?: string | Date | null) => (v ? new Date(v) : null);

export function fmtDate(v?: string | Date | null, f = 'd MMM yyyy') {
  const x = d(v);
  return x ? format(x, f) : '—';
}

export function fmtTime(v?: string | Date | null) {
  const x = d(v);
  return x ? format(x, 'HH:mm') : '—';
}

/** "Today 14:30", "Tomorrow 09:00", "Thu 20 Nov 10:15" */
export function fmtWhen(v?: string | Date | null) {
  const x = d(v);
  if (!x) return '—';
  if (isToday(x)) return `Today ${format(x, 'HH:mm')}`;
  if (isTomorrow(x)) return `Tomorrow ${format(x, 'HH:mm')}`;
  if (isYesterday(x)) return `Yesterday ${format(x, 'HH:mm')}`;
  return format(x, 'EEE d MMM HH:mm');
}

export function ago(v?: string | Date | null) {
  const x = d(v);
  if (!x) return '—';
  const s = formatDistanceToNowStrict(x, { addSuffix: true });
  return s.replace(' seconds', 's').replace(' second', 's').replace(' minutes', ' min').replace(' minute', ' min').replace(' hours', 'h').replace(' hour', 'h');
}

export function duration(start: string | Date, end: string | Date) {
  const m = Math.round((+new Date(end) - +new Date(start)) / 60000);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

export function fmtMins(m: number) {
  if (m < 60) return `${m} min`;
  if (m % 1440 === 0) return `${m / 1440} day${m === 1440 ? '' : 's'}`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}

export const daysUntil = (v?: string | Date | null) => {
  const x = d(v);
  return x ? Math.ceil((+x - Date.now()) / 86_400_000) : null;
};

export const num = (n: number, digits = 0) =>
  new Intl.NumberFormat('en-US', { maximumFractionDigits: digits, minimumFractionDigits: 0 }).format(n);

export const birr = (n: number) => `${num(n, 0)} ETB`;

export const cellLabel = (row: number, col: number) => `${'ABCDEFGHIJKL'[row]}${col + 1}`;

export const STATUS_LABEL: Record<string, string> = {
  available: 'Available',
  in_use: 'In use',
  maintenance: 'Maintenance',
  out_of_service: 'Out of service',
  retired: 'Retired',
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Declined',
  checked_in: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
  no_show: 'No-show',
  stored: 'Stored',
  depleted: 'Depleted',
  disposed: 'Disposed',
  shipped: 'Shipped',
  open: 'Open',
  in_progress: 'In progress',
  waiting_parts: 'Waiting parts',
  resolved: 'Resolved',
  investigating: 'Investigating',
  closed: 'Closed',
  planning: 'Planning',
  active: 'Active',
  paused: 'Paused',
  invited: 'Invited',
  suspended: 'Suspended',
};

export type Tone = 'ok' | 'info' | 'warn' | 'danger' | 'neutral' | 'accent';

export const STATUS_TONE: Record<string, Tone> = {
  available: 'ok',
  in_use: 'info',
  maintenance: 'warn',
  out_of_service: 'danger',
  retired: 'neutral',
  pending: 'warn',
  approved: 'ok',
  rejected: 'danger',
  checked_in: 'info',
  completed: 'neutral',
  cancelled: 'neutral',
  no_show: 'danger',
  stored: 'ok',
  depleted: 'neutral',
  disposed: 'neutral',
  shipped: 'neutral',
  open: 'warn',
  in_progress: 'info',
  waiting_parts: 'warn',
  resolved: 'ok',
  investigating: 'info',
  closed: 'neutral',
  planning: 'neutral',
  active: 'ok',
  paused: 'warn',
  invited: 'info',
  suspended: 'danger',
  low: 'neutral',
  medium: 'info',
  high: 'warn',
  critical: 'danger',
  minor: 'neutral',
  moderate: 'warn',
  major: 'danger',
};
