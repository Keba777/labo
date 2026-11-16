import { describe, expect, it } from 'vitest';
import { canTransition, checkBookingRules, overlaps, RuleInput } from '../src/modules/booking.rules';
import { GENESIS, hashEntry, verifyChain } from '../src/lib/hashchain';
import { can } from '../src/lib/permissions';
import { parseCsv, toCsv } from '../src/lib/http';

const now = new Date('2026-11-16T08:00:00Z');
const h = (hours: number) => new Date(now.getTime() + hours * 3600_000);
const base: RuleInput = {
  start: h(2),
  end: h(3),
  now,
  rules: { minMinutes: 15, maxMinutes: 240, maxDaysAhead: 30, requiresCertification: false },
  equipmentStatus: 'available',
  canBypassRules: false,
};

describe('booking rules', () => {
  it('accepts a normal booking', () => expect(checkBookingRules(base)).toBeNull());
  it('rejects end before start', () => expect(checkBookingRules({ ...base, end: h(1) })?.code).toBe('INVALID_RANGE'));
  it('rejects past bookings', () => expect(checkBookingRules({ ...base, start: h(-2), end: h(-1) })?.code).toBe('IN_THE_PAST'));
  it('enforces min and max duration', () => {
    expect(checkBookingRules({ ...base, end: new Date(h(2).getTime() + 10 * 60000) })?.code).toBe('TOO_SHORT');
    expect(checkBookingRules({ ...base, end: h(7) })?.code).toBe('TOO_LONG');
  });
  it('enforces booking horizon', () => expect(checkBookingRules({ ...base, start: h(24 * 40), end: h(24 * 40 + 1) })?.code).toBe('TOO_FAR_AHEAD'));
  it('blocks instruments under maintenance', () => expect(checkBookingRules({ ...base, equipmentStatus: 'maintenance' })?.code).toBe('EQUIPMENT_UNAVAILABLE'));
  it('blocks when calibration falls due before the booking ends', () =>
    expect(checkBookingRules({ ...base, calibrationDueAt: h(2.5) })?.code).toBe('CALIBRATION_OVERDUE'));

  describe('training gate', () => {
    const gated = { ...base, rules: { ...base.rules, requiresCertification: true } };
    it('blocks uncertified users', () => expect(checkBookingRules(gated)?.code).toBe('NOT_CERTIFIED'));
    it('blocks when certification expires mid-booking', () => expect(checkBookingRules({ ...gated, certifiedUntil: h(2.5) })?.code).toBe('CERTIFICATION_EXPIRES'));
    it('allows certified users', () => expect(checkBookingRules({ ...gated, certifiedUntil: h(1000) })).toBeNull());
    it('lets managers bypass training and duration rules', () => expect(checkBookingRules({ ...gated, end: h(20), canBypassRules: true })).toBeNull());
    it('never lets anyone bypass maintenance', () => expect(checkBookingRules({ ...gated, canBypassRules: true, equipmentStatus: 'out_of_service' })?.code).toBe('EQUIPMENT_UNAVAILABLE'));
  });
});

describe('overlap with buffer', () => {
  it('detects direct overlap', () => expect(overlaps(h(1), h(2), h(1.5), h(3))).toBe(true));
  it('back-to-back is fine without buffer', () => expect(overlaps(h(1), h(2), h(2), h(3))).toBe(false));
  it('back-to-back clashes with a 10-minute buffer', () => expect(overlaps(h(1), h(2), h(2), h(3), 10)).toBe(true));
});

describe('state machine', () => {
  it('allows pending → approved → checked_in → completed', () => {
    expect(canTransition('pending', 'approved')).toBe(true);
    expect(canTransition('approved', 'checked_in')).toBe(true);
    expect(canTransition('checked_in', 'completed')).toBe(true);
  });
  it('forbids skipping or reviving', () => {
    expect(canTransition('pending', 'checked_in')).toBe(false);
    expect(canTransition('cancelled', 'approved')).toBe(false);
    expect(canTransition('completed', 'cancelled')).toBe(false);
  });
});

describe('hash-chained audit log', () => {
  const mk = () => {
    let prev = GENESIS;
    return [1, 2, 3].map((seq) => {
      const p = { seq, action: 'x.y', entity: 'Thing', summary: `entry ${seq}`, createdAt: new Date(2026, 0, seq) };
      const hash = hashEntry(prev, p);
      const row = { ...p, prevHash: prev, hash };
      prev = hash;
      return row;
    });
  };
  it('verifies an untouched chain', () => expect(verifyChain(mk()).ok).toBe(true));
  it('detects an edited entry', () => {
    const c = mk();
    c[1].summary = 'tampered';
    expect(verifyChain(c)).toMatchObject({ ok: false, brokenAt: 2 });
  });
  it('detects a deleted entry', () => {
    const c = mk();
    c.splice(1, 1);
    expect(verifyChain(c)).toMatchObject({ ok: false, brokenAt: 3 });
  });
});

describe('permissions', () => {
  it('students can book but not approve', () => {
    expect(can('student', 'booking:create')).toBe(true);
    expect(can('student', 'booking:approve')).toBe(false);
  });
  it('auditors are read-only', () => {
    expect(can('auditor', 'audit:read')).toBe(true);
    expect(can('auditor', 'booking:create')).toBe(false);
  });
  it('admin has everything', () => expect(can('admin', 'anything:at-all')).toBe(true));
});

describe('csv', () => {
  it('round-trips quoted fields', () => {
    const rows = parseCsv('type,name\nDNA,"Plant 1, leaf"\nRNA,"say ""hi"""\n');
    expect(rows).toEqual([
      { type: 'DNA', name: 'Plant 1, leaf' },
      { type: 'RNA', name: 'say "hi"' },
    ]);
  });
  it('neutralises formula injection on export', () => expect(toCsv([{ a: '=HYPERLINK("x")' }], ['a'])).toContain(`'=HYPERLINK`));
});
