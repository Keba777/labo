/**
 * Background worker — separate process/container from the API.
 *  - "email" queue: sends transactional email (retries with backoff)
 *  - "sweeps" queue: repeatable jobs (no-shows, reminders, expiry, calibration, certifications)
 * Realtime pushes go through the Socket.io Redis emitter, so users see them live.
 */
import { Queue, Worker } from 'bullmq';
import { Emitter } from '@socket.io/redis-emitter';
import { connectDb } from './lib/db';
import { createRedis } from './lib/redis';
import { logger } from './lib/logger';
import { setEmitter, emitToLab } from './lib/realtime';
import { sendEmail } from './lib/mailer';
import type { EmailJob } from './lib/queues';
import { Booking, Certification, Equipment, InventoryItem, InventoryLot, Lab, User } from './models';
import { labUsersWithRoles, notify } from './lib/notify';
import { appendAudit } from './lib/audit';

const fmt = (d: Date) => d.toLocaleString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Addis_Ababa' });
const today = () => new Date().toISOString().slice(0, 10);

/** Approved bookings nobody checked into within the grace period → no_show, reliability −10. */
async function sweepNoShows() {
  const labs = await Lab.find().lean();
  let total = 0;
  for (const lab of labs) {
    const grace = (lab.settings?.noShowGraceMin ?? 15) * 60000;
    const late = await Booking.find({ lab: lab._id, status: 'approved', start: { $lte: new Date(Date.now() - grace) } }).populate('equipment', 'name').lean();
    for (const b of late) {
      const r = await Booking.updateOne({ _id: b._id, status: 'approved' }, { $set: { status: 'no_show' } });
      if (!r.modifiedCount) continue;
      total++;
      await User.updateOne({ _id: b.user }, [{ $set: { reliability: { $max: [0, { $subtract: ['$reliability', 10] }] } } }]);
      const name = (b.equipment as unknown as { name: string })?.name;
      await notify([b.user], { type: 'booking.no_show', lab: lab._id, title: `Marked as no-show: ${name}`, body: `You didn't check in to your ${fmt(b.start)} slot. Repeated no-shows lower your reliability score.`, link: '/bookings', tone: 'danger' });
      await appendAudit({ action: 'booking.no_show', entity: 'Booking', entityId: b._id, lab: lab._id, summary: `No-show on ${name} ${fmt(b.start)}` }, { actorName: 'System' });
      emitToLab(lab._id, 'bookings:changed', {});
    }
  }
  return total;
}

/** Remind people ~1 hour before an approved booking. */
async function sweepReminders() {
  const soon = await Booking.find({ status: 'approved', remindedAt: null, start: { $gte: new Date(), $lte: new Date(Date.now() + 65 * 60000) } }).populate('equipment', 'name').lean();
  for (const b of soon) {
    const r = await Booking.updateOne({ _id: b._id, remindedAt: null }, { $set: { remindedAt: new Date() } });
    if (!r.modifiedCount) continue;
    const name = (b.equipment as unknown as { name: string })?.name;
    await notify([b.user], { type: 'booking.reminder', lab: b.lab, title: `Starting soon: ${name}`, body: `${fmt(b.start)}. Scan the instrument's QR label to check in.`, link: '/bookings', email: true, dedupeKey: `remind:${b._id}` });
  }
  return soon.length;
}

/** Daily-deduped alerts for low stock, expiring lots, calibration and certifications. */
async function sweepCompliance() {
  const labs = await Lab.find().lean();
  const in14 = new Date(Date.now() + 14 * 86_400_000);
  const in30 = new Date(Date.now() + 30 * 86_400_000);
  for (const lab of labs) {
    const staff = await labUsersWithRoles(lab._id, ['manager', 'technician']);

    const low = await InventoryItem.find({ lab: lab._id, deletedAt: null, reorderLevel: { $gt: 0 }, $expr: { $lte: ['$quantity', '$reorderLevel'] } }).lean();
    for (const i of low) {
      await notify(staff, { type: 'inventory.low', lab: lab._id, title: `Low stock: ${i.name}`, body: `${i.quantity} ${i.unit} left (reorder at ${i.reorderLevel})`, link: `/inventory/${i._id}`, tone: 'warning', dedupeKey: `low:${i._id}:${today()}` });
    }

    const expiring = await InventoryLot.find({ lab: lab._id, status: 'active', quantity: { $gt: 0 }, expiresAt: { $lte: in14 } }).populate('item', 'name').lean();
    for (const l of expiring) {
      const expired = l.expiresAt! < new Date();
      const name = (l.item as unknown as { name: string })?.name;
      await notify(staff, { type: 'inventory.expiry', lab: lab._id, title: `${expired ? 'Expired' : 'Expiring'}: ${name} (lot ${l.lotNumber})`, body: `${expired ? 'Expired' : 'Expires'} ${l.expiresAt!.toDateString()}`, link: `/inventory/${l.item && (l.item as unknown as { _id: string })._id}`, tone: expired ? 'danger' : 'warning', dedupeKey: `exp:${l._id}:${expired ? 'x' : 'soon'}` });
    }

    const cal = await Equipment.find({ lab: lab._id, deletedAt: null, 'calibration.intervalDays': { $gt: 0 }, 'calibration.nextDueAt': { $lte: in14 } }).lean();
    for (const e of cal) {
      await notify(staff, { type: 'equipment.calibration', lab: lab._id, title: `Calibration due: ${e.name}`, body: `Due ${e.calibration!.nextDueAt!.toDateString()}. Bookings past this date are blocked.`, link: `/equipment/${e._id}`, tone: 'warning', dedupeKey: `cal:${e._id}:${e.calibration!.nextDueAt!.toISOString().slice(0, 10)}` });
    }

    const certs = await Certification.find({ lab: lab._id, revokedAt: null, expiresAt: { $gt: new Date(), $lte: in30 } }).populate('equipment', 'name').lean();
    for (const c of certs) {
      const name = (c.equipment as unknown as { name: string })?.name;
      await notify([c.user], { type: 'certification.expiring', lab: lab._id, title: `Certification expiring: ${name}`, body: `Expires ${c.expiresAt.toDateString()}. Ask your lab manager to renew it.`, link: `/training`, tone: 'warning', email: true, dedupeKey: `cert:${c._id}` });
    }
  }
}

async function main() {
  await connectDb();
  setEmitter(new Emitter(createRedis()));

  new Worker<EmailJob>(
    'email',
    async (job) => {
      await sendEmail(job.data);
      logger.info({ to: job.data.to, subject: job.data.subject }, 'email sent');
    },
    { connection: createRedis(), concurrency: 4 },
  ).on('failed', (job, err) => logger.warn({ err: err.message, id: job?.id }, 'email failed'));

  const sweeps = new Queue('sweeps', { connection: createRedis() });
  await sweeps.upsertJobScheduler('no-shows', { every: 60_000 }, { name: 'no-shows' });
  await sweeps.upsertJobScheduler('reminders', { every: 5 * 60_000 }, { name: 'reminders' });
  await sweeps.upsertJobScheduler('compliance', { every: 60 * 60_000 }, { name: 'compliance' });

  new Worker(
    'sweeps',
    async (job) => {
      const started = Date.now();
      let n: number | void = undefined;
      if (job.name === 'no-shows') n = await sweepNoShows();
      if (job.name === 'reminders') n = await sweepReminders();
      if (job.name === 'compliance') await sweepCompliance();
      logger.debug({ job: job.name, n, ms: Date.now() - started }, 'sweep done');
    },
    { connection: createRedis(), concurrency: 1 },
  ).on('failed', (job, err) => logger.error({ err, job: job?.name }, 'sweep failed'));

  // Run compliance once at boot so a fresh demo has alerts immediately.
  sweepCompliance().catch((err) => logger.error({ err }, 'initial compliance sweep failed'));
  logger.info('labo worker started');
}

main().catch((err) => {
  logger.fatal({ err }, 'worker failed to start');
  process.exit(1);
});
