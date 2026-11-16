import type { Request } from 'express';
import { Types } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { ACTIVE_BOOKING, Booking, Certification, Equipment, Lab, User } from '../models';
import { AppError, conflict, forbidden, notFound } from '../lib/errors';
import { inTransaction } from '../lib/db';
import { audit } from '../lib/audit';
import { emitToLab } from '../lib/realtime';
import { labUsersWithRoles, notify } from '../lib/notify';
import { can } from '../lib/permissions';
import { canTransition, checkBookingRules } from './booking.rules';

export interface CreateBookingInput {
  equipment: string;
  start: Date;
  end: Date;
  purpose?: string;
  project?: string;
  repeatWeeks?: number; // 0 = single booking; N = N extra weekly occurrences
  forUser?: string; // managers may book on behalf of someone
}

const fmt = (d: Date) =>
  d.toLocaleString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Addis_Ababa' });

export async function createBooking(req: Request, input: CreateBookingInput) {
  const labId = req.lab!.id;
  const bypass = can(req.lab!.role, 'booking:bypass-rules');
  const userId = input.forUser && bypass ? new Types.ObjectId(input.forUser) : req.user!._id;

  const [equipment, lab] = await Promise.all([
    Equipment.findOne({ _id: input.equipment, lab: labId, deletedAt: null }).lean(),
    Lab.findById(labId).lean(),
  ]);
  if (!equipment) throw notFound('Instrument');

  const cert = equipment.bookingRules?.requiresCertification
    ? await Certification.findOne({ user: userId, equipment: equipment._id, revokedAt: null }).sort({ expiresAt: -1 }).lean()
    : null;

  const occurrences: { start: Date; end: Date }[] = [];
  const weeks = Math.min(Math.max(input.repeatWeeks ?? 0, 0), 15);
  for (let w = 0; w <= weeks; w++) {
    const shift = w * 7 * 86_400_000;
    occurrences.push({ start: new Date(input.start.getTime() + shift), end: new Date(input.end.getTime() + shift) });
  }

  for (const occ of occurrences) {
    const violation = checkBookingRules({
      start: occ.start,
      end: occ.end,
      now: new Date(),
      rules: {
        minMinutes: equipment.bookingRules?.minMinutes ?? 15,
        maxMinutes: equipment.bookingRules?.maxMinutes ?? 240,
        // recurring series may legitimately extend past the normal horizon
        maxDaysAhead: (equipment.bookingRules?.maxDaysAhead ?? 30) + weeks * 7,
        requiresCertification: !!equipment.bookingRules?.requiresCertification,
      },
      equipmentStatus: equipment.status,
      calibrationDueAt: equipment.calibration?.intervalDays ? equipment.calibration.nextDueAt : null,
      certifiedUntil: cert?.expiresAt ?? null,
      canBypassRules: bypass,
    });
    if (violation) throw new AppError(violation.status, violation.code, violation.message);
  }

  const needsApproval = !!equipment.bookingRules?.requiresApproval && !bypass;
  const buffer = equipment.bookingRules?.bufferMinutes ?? lab?.settings?.bookingBufferMin ?? 0;
  const seriesId = weeks > 0 ? randomUUID() : undefined;

  /**
   * Concurrency: the $inc on the equipment document makes every booking
   * transaction for the same instrument write the same document. MongoDB
   * detects the write conflict, aborts all but one, and withTransaction
   * retries the losers — which then *see* the winner's booking and get a 409.
   */
  const created = await inTransaction(async (session) => {
    await Equipment.updateOne({ _id: equipment._id }, { $inc: { bookingSeq: 1 } }, { session });
    const docs = [];
    for (const occ of occurrences) {
      const pad = buffer * 60000;
      const clash = await Booking.findOne({
        equipment: equipment._id,
        status: { $in: ACTIVE_BOOKING },
        start: { $lt: new Date(occ.end.getTime() + pad) },
        end: { $gt: new Date(occ.start.getTime() - pad) },
      })
        .session(session)
        .populate('user', 'name')
        .lean();
      if (clash) {
        throw conflict('SLOT_TAKEN', `That slot overlaps a booking by ${(clash.user as unknown as { name: string })?.name ?? 'someone'} (${fmt(clash.start)}–${fmt(clash.end).split(' ').pop()}, incl. ${buffer} min buffer)`, {
          start: clash.start,
          end: clash.end,
        });
      }
      docs.push({
        lab: labId,
        equipment: equipment._id,
        user: userId,
        project: input.project || undefined,
        start: occ.start,
        end: occ.end,
        purpose: input.purpose ?? '',
        status: needsApproval ? 'pending' : 'approved',
        seriesId,
        ...(needsApproval ? {} : { decidedAt: new Date(), decidedBy: bypass ? req.user!._id : undefined }),
      });
    }
    return Booking.insertMany(docs, { session });
  });

  const first = created[0];
  audit(req, {
    action: 'booking.create',
    entity: 'Booking',
    entityId: first._id,
    summary: `Booked ${equipment.name} ${fmt(first.start)}${created.length > 1 ? ` (+${created.length - 1} weekly)` : ''}${needsApproval ? ' — awaiting approval' : ''}`,
  });
  emitToLab(labId, 'bookings:changed', { equipment: equipment._id });

  if (needsApproval) {
    const managers = await labUsersWithRoles(labId, ['manager', 'admin']);
    notify(managers, {
      type: 'booking.pending',
      lab: labId,
      title: `${req.user!.name} requested ${equipment.name}`,
      body: `${fmt(first.start)} · ${input.purpose || 'No purpose given'}`,
      link: '/bookings?tab=approvals',
      tone: 'warning',
    });
  }
  return created;
}

type Action = 'approve' | 'reject' | 'cancel' | 'checkin' | 'checkout';
const TARGET: Record<Action, string> = {
  approve: 'approved',
  reject: 'rejected',
  cancel: 'cancelled',
  checkin: 'checked_in',
  checkout: 'completed',
};

export async function transitionBooking(req: Request, id: string, action: Action, note?: string) {
  const booking = await Booking.findOne({ _id: id, lab: req.lab!.id });
  if (!booking) throw notFound('Booking');
  const isOwner = String(booking.user) === String(req.user!._id);
  const role = req.lab!.role;

  if (action === 'approve' || action === 'reject') {
    if (!can(role, 'booking:approve')) throw forbidden();
  } else if (!isOwner && !can(role, 'booking:manage')) {
    throw forbidden('Only the person who booked can do that');
  }

  const to = TARGET[action];
  if (!canTransition(booking.status, to)) {
    throw conflict('INVALID_TRANSITION', `Cannot ${action} a booking that is ${booking.status.replace('_', ' ')}`);
  }

  const now = new Date();
  const equipment = await Equipment.findById(booking.equipment);
  if (!equipment) throw notFound('Instrument');

  if (action === 'checkin') {
    const earliest = booking.start.getTime() - 15 * 60000;
    if (now.getTime() < earliest) throw conflict('TOO_EARLY', 'You can check in up to 15 minutes before your slot');
    if (now > booking.end) throw conflict('TOO_LATE', 'This booking has already ended');
    if (equipment.status !== 'available') throw conflict('EQUIPMENT_BUSY', `Instrument is ${equipment.status.replace('_', ' ')}`);
    booking.checkedInAt = now;
    equipment.status = 'in_use';
  }
  if (action === 'checkout') {
    booking.checkedOutAt = now;
    const minutes = Math.max(1, Math.round((now.getTime() - (booking.checkedInAt ?? booking.start).getTime()) / 60000));
    equipment.usageMinutes = (equipment.usageMinutes ?? 0) + minutes;
    if (equipment.status === 'in_use') equipment.status = 'available';
  }
  if (action === 'approve' || action === 'reject') {
    booking.decidedBy = req.user!._id;
    booking.decidedAt = now;
    booking.decisionNote = note;
  }
  if (action === 'cancel') booking.cancelReason = note;

  booking.status = to as typeof booking.status;
  await booking.save();
  if (equipment.isModified()) await equipment.save();

  audit(req, { action: `booking.${action}`, entity: 'Booking', entityId: booking._id, summary: `${action} · ${equipment.name} ${fmt(booking.start)}${note ? ` — ${note}` : ''}` });
  emitToLab(req.lab!.id, 'bookings:changed', { equipment: equipment._id });
  if (action === 'checkin' || action === 'checkout') emitToLab(req.lab!.id, 'board:changed', { equipment: equipment._id });

  if ((action === 'approve' || action === 'reject') && !isOwner) {
    notify([booking.user], {
      type: `booking.${to}`,
      lab: req.lab!.id,
      title: action === 'approve' ? `Booking approved: ${equipment.name}` : `Booking declined: ${equipment.name}`,
      body: `${fmt(booking.start)}${note ? `\n“${note}”` : ''}`,
      link: '/bookings',
      tone: action === 'approve' ? 'success' : 'danger',
      email: true,
    });
  }
  if (action === 'cancel' && !isOwner) {
    notify([booking.user], { type: 'booking.cancelled', lab: req.lab!.id, title: `Your ${equipment.name} booking was cancelled`, body: note ?? '', link: '/bookings', tone: 'warning', email: true });
  }
  return booking;
}

/** Used by maintenance: cancel future bookings when an instrument goes down. */
export async function cancelFutureBookings(labId: unknown, equipmentId: unknown, reason: string) {
  const affected = await Booking.find({ equipment: equipmentId, status: { $in: ['pending', 'approved'] }, start: { $gt: new Date() } }).lean();
  if (!affected.length) return 0;
  await Booking.updateMany({ _id: { $in: affected.map((b) => b._id) } }, { $set: { status: 'cancelled', cancelReason: reason } });
  const eq = await Equipment.findById(equipmentId).lean();
  const users = Array.from(new Set(affected.map((b) => String(b.user))));
  notify(users, {
    type: 'booking.cancelled',
    lab: labId,
    title: `${eq?.name} is down — your bookings were cancelled`,
    body: reason,
    link: '/bookings',
    tone: 'danger',
    email: true,
  });
  emitToLab(labId, 'bookings:changed', { equipment: equipmentId });
  return affected.length;
}

export async function userName(id: unknown) {
  return (await User.findById(id).select('name').lean())?.name ?? 'Someone';
}
