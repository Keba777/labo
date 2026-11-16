/**
 * Pure booking rules — no database access, so they are unit-tested directly.
 * The service layer feeds them the equipment, the actor's capabilities and the clock.
 */
export interface RuleInput {
  start: Date;
  end: Date;
  now: Date;
  rules: {
    minMinutes: number;
    maxMinutes: number;
    maxDaysAhead: number;
    requiresCertification: boolean;
  };
  equipmentStatus: string;
  calibrationDueAt?: Date | null;
  certifiedUntil?: Date | null; // undefined/null = not certified
  canBypassRules: boolean; // managers
}

export interface RuleViolation {
  code: string;
  message: string;
  status: number;
}

export function checkBookingRules(i: RuleInput): RuleViolation | null {
  const minutes = (i.end.getTime() - i.start.getTime()) / 60000;
  if (!(minutes > 0)) return { code: 'INVALID_RANGE', message: 'End time must be after start time', status: 422 };

  if (['maintenance', 'out_of_service', 'retired'].includes(i.equipmentStatus)) {
    return { code: 'EQUIPMENT_UNAVAILABLE', message: `This instrument is ${i.equipmentStatus.replace(/_/g, ' ')} and cannot be booked`, status: 409 };
  }
  if (i.calibrationDueAt && i.calibrationDueAt < i.end) {
    return { code: 'CALIBRATION_OVERDUE', message: 'Calibration is due before this booking ends. A technician must calibrate it first.', status: 409 };
  }
  if (i.rules.requiresCertification && !i.canBypassRules) {
    if (!i.certifiedUntil) {
      return { code: 'NOT_CERTIFIED', message: 'You need to be certified on this instrument before booking it. Ask your lab manager for training.', status: 403 };
    }
    if (i.certifiedUntil < i.end) {
      return { code: 'CERTIFICATION_EXPIRES', message: 'Your certification expires before this booking ends. Renew it first.', status: 403 };
    }
  }
  if (i.canBypassRules) return null;

  if (i.start.getTime() < i.now.getTime() - 5 * 60000) {
    return { code: 'IN_THE_PAST', message: 'Bookings must start in the future', status: 422 };
  }
  if (minutes < i.rules.minMinutes) {
    return { code: 'TOO_SHORT', message: `Minimum booking is ${i.rules.minMinutes} minutes`, status: 422 };
  }
  if (minutes > i.rules.maxMinutes) {
    return { code: 'TOO_LONG', message: `Maximum booking is ${fmtMinutes(i.rules.maxMinutes)}`, status: 422 };
  }
  const daysAhead = (i.start.getTime() - i.now.getTime()) / 86_400_000;
  if (daysAhead > i.rules.maxDaysAhead) {
    return { code: 'TOO_FAR_AHEAD', message: `You can book at most ${i.rules.maxDaysAhead} days ahead`, status: 422 };
  }
  return null;
}

/** Two intervals overlap once each is padded by the buffer. */
export function overlaps(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date, bufferMin = 0) {
  const pad = bufferMin * 60000;
  return aStart.getTime() < bEnd.getTime() + pad && aEnd.getTime() + pad > bStart.getTime();
}

export function fmtMinutes(m: number) {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/** Allowed state transitions — anything not listed is rejected. */
export const TRANSITIONS: Record<string, string[]> = {
  pending: ['approved', 'rejected', 'cancelled'],
  approved: ['checked_in', 'cancelled', 'no_show'],
  checked_in: ['completed'],
  rejected: [],
  cancelled: [],
  completed: [],
  no_show: [],
};

export const canTransition = (from: string, to: string) => TRANSITIONS[from]?.includes(to) ?? false;
