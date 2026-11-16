import { Schema, model, Types, InferSchemaType } from 'mongoose';
import { ROLES } from '../lib/permissions';

const { ObjectId } = Schema.Types;

/* ───────────── User ───────────── */
const membershipSchema = new Schema(
  {
    lab: { type: ObjectId, ref: 'Lab', required: true },
    role: { type: String, enum: ROLES, required: true },
  },
  { _id: false },
);

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, select: false },
    title: { type: String, default: '' }, // e.g. "MSc student, Microbiology"
    phone: { type: String, default: '' },
    isSuperAdmin: { type: Boolean, default: false },
    memberships: { type: [membershipSchema], default: [] },
    status: { type: String, enum: ['active', 'invited', 'suspended'], default: 'active' },
    inviteTokenHash: { type: String, select: false },
    inviteExpiresAt: { type: Date, select: false },
    resetTokenHash: { type: String, select: false },
    resetExpiresAt: { type: Date, select: false },
    lastLoginAt: Date,
    reliability: { type: Number, default: 100, min: 0, max: 100 }, // drops on no-shows
    notificationPrefs: {
      email: { type: Boolean, default: true },
    },
    deletedAt: Date,
  },
  { timestamps: true },
);
userSchema.index({ 'memberships.lab': 1 });
export const User = model('User', userSchema);
export type UserDoc = InferSchemaType<typeof userSchema> & { _id: Types.ObjectId };

/* ───────────── Session (refresh-token family) ───────────── */
const sessionSchema = new Schema(
  {
    user: { type: ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    family: { type: String, required: true, index: true },
    replacedAt: Date, // set once rotated; presenting it again == reuse
    revokedAt: Date,
    userAgent: String,
    ip: String,
    lastUsedAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);
sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export const Session = model('Session', sessionSchema);

/* ───────────── Lab ───────────── */
const labSchema = new Schema(
  {
    name: { type: String, required: true },
    code: { type: String, required: true, unique: true, uppercase: true },
    department: { type: String, default: '' },
    description: { type: String, default: '' },
    coverImage: { type: String, default: '' },
    settings: {
      bookingBufferMin: { type: Number, default: 10 },
      openFrom: { type: String, default: '07:00' },
      openTo: { type: String, default: '20:00' },
      noShowGraceMin: { type: Number, default: 15 },
    },
  },
  { timestamps: true },
);
export const Lab = model('Lab', labSchema);

/* ───────────── Location hierarchy: room → storage → rack → box ───────────── */
const locationSchema = new Schema(
  {
    lab: { type: ObjectId, ref: 'Lab', required: true },
    parent: { type: ObjectId, ref: 'Location', default: null },
    type: { type: String, enum: ['room', 'storage', 'shelf', 'rack', 'box'], required: true },
    name: { type: String, required: true },
    code: { type: String, default: '' },
    path: { type: String, required: true }, // materialized: "Room 204 / -80 °C Freezer A / Rack 2 / Box 3"
    grid: { rows: Number, cols: Number }, // boxes only
    conditions: { tempC: Number, kind: { type: String, default: '' } }, // e.g. -80, "ultra-low freezer"
    safetyLevel: { type: String, default: '' }, // BSL-1, BSL-2
    ppe: { type: [String], default: [] },
    capacity: Number,
  },
  { timestamps: true },
);
locationSchema.index({ lab: 1, type: 1 });
locationSchema.index({ parent: 1 });
export const Location = model('Location', locationSchema);

/* ───────────── Counter (human-readable sequential codes) ───────────── */
const counterSchema = new Schema({ _id: String, seq: { type: Number, default: 0 } });
export const Counter = model('Counter', counterSchema);

export async function nextSeq(name: string): Promise<number> {
  const c = await Counter.findOneAndUpdate({ _id: name }, { $inc: { seq: 1 } }, { upsert: true, new: true });
  return c!.seq;
}

/* ───────────── Audit log: append-only, hash-chained ───────────── */
const auditSchema = new Schema(
  {
    seq: { type: Number, required: true, unique: true },
    actor: { type: ObjectId, ref: 'User' },
    actorName: String,
    action: { type: String, required: true }, // booking.approve
    entity: { type: String, required: true }, // Booking
    entityId: String,
    lab: { type: ObjectId, ref: 'Lab' },
    summary: String,
    diff: Schema.Types.Mixed,
    ip: String,
    userAgent: String,
    prevHash: { type: String, required: true },
    hash: { type: String, required: true },
    createdAt: { type: Date, required: true },
  },
  { versionKey: false },
);
auditSchema.index({ lab: 1, createdAt: -1 });
auditSchema.index({ entity: 1, entityId: 1 });
export const AuditLog = model('AuditLog', auditSchema);

/* ───────────── Notification ───────────── */
const notificationSchema = new Schema(
  {
    user: { type: ObjectId, ref: 'User', required: true },
    lab: { type: ObjectId, ref: 'Lab' },
    type: { type: String, required: true },
    title: { type: String, required: true },
    body: { type: String, default: '' },
    link: { type: String, default: '' },
    tone: { type: String, enum: ['info', 'success', 'warning', 'danger'], default: 'info' },
    dedupeKey: String,
    readAt: Date,
  },
  { timestamps: true },
);
notificationSchema.index({ user: 1, createdAt: -1 });
notificationSchema.index({ user: 1, dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' } } });
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 90 });
export const Notification = model('Notification', notificationSchema);
