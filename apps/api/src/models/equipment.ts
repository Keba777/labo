import { Schema, model } from 'mongoose';

const { ObjectId } = Schema.Types;

export const EQUIPMENT_STATUS = ['available', 'in_use', 'maintenance', 'out_of_service', 'retired'] as const;

const equipmentSchema = new Schema(
  {
    lab: { type: ObjectId, ref: 'Lab', required: true },
    location: { type: ObjectId, ref: 'Location' },
    name: { type: String, required: true, trim: true },
    model: { type: String, default: '' },
    manufacturer: { type: String, default: '' },
    category: { type: String, default: 'General' },
    serialNo: { type: String, default: '' },
    assetTag: { type: String, required: true, unique: true }, // LB-EQ-0001
    description: { type: String, default: '' },
    image: { type: String, default: '' },
    status: { type: String, enum: EQUIPMENT_STATUS, default: 'available' },
    purchasedAt: Date,
    warrantyUntil: Date,
    bookingRules: {
      minMinutes: { type: Number, default: 15 },
      maxMinutes: { type: Number, default: 240 },
      maxDaysAhead: { type: Number, default: 30 },
      requiresApproval: { type: Boolean, default: false },
      requiresCertification: { type: Boolean, default: false },
      bufferMinutes: { type: Number, default: 10 },
      costPerHour: { type: Number, default: 0 },
    },
    training: {
      sopTitle: { type: String, default: '' },
      validityDays: { type: Number, default: 365 },
    },
    calibration: {
      intervalDays: { type: Number, default: 0 }, // 0 = not calibrated equipment
      lastAt: Date,
      nextDueAt: Date,
    },
    usageMinutes: { type: Number, default: 0 },
    bookingSeq: { type: Number, default: 0 }, // bumped inside booking txns → serializes concurrent bookings
    deletedAt: Date,
  },
  { timestamps: true },
);
equipmentSchema.index({ lab: 1, status: 1 });
equipmentSchema.index({ name: 'text', model: 'text', manufacturer: 'text', assetTag: 'text' });
export const Equipment = model('Equipment', equipmentSchema);

export const BOOKING_STATUS = [
  'pending',
  'approved',
  'rejected',
  'checked_in',
  'completed',
  'cancelled',
  'no_show',
] as const;
export const ACTIVE_BOOKING = ['pending', 'approved', 'checked_in'] as const;

const bookingSchema = new Schema(
  {
    lab: { type: ObjectId, ref: 'Lab', required: true },
    equipment: { type: ObjectId, ref: 'Equipment', required: true },
    user: { type: ObjectId, ref: 'User', required: true },
    project: { type: ObjectId, ref: 'Project' },
    start: { type: Date, required: true },
    end: { type: Date, required: true },
    status: { type: String, enum: BOOKING_STATUS, default: 'pending' },
    purpose: { type: String, default: '' },
    seriesId: String,
    decidedBy: { type: ObjectId, ref: 'User' },
    decidedAt: Date,
    decisionNote: String,
    checkedInAt: Date,
    checkedOutAt: Date,
    remindedAt: Date,
    cancelReason: String,
  },
  { timestamps: true },
);
bookingSchema.index({ equipment: 1, start: 1, end: 1 });
bookingSchema.index({ user: 1, start: -1 });
bookingSchema.index({ lab: 1, status: 1, start: 1 });
export const Booking = model('Booking', bookingSchema);

const certificationSchema = new Schema(
  {
    lab: { type: ObjectId, ref: 'Lab', required: true },
    user: { type: ObjectId, ref: 'User', required: true },
    equipment: { type: ObjectId, ref: 'Equipment', required: true },
    certifiedBy: { type: ObjectId, ref: 'User' },
    certifiedAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true },
    revokedAt: Date,
    note: String,
  },
  { timestamps: true },
);
certificationSchema.index({ user: 1, equipment: 1 });
export const Certification = model('Certification', certificationSchema);

const ticketSchema = new Schema(
  {
    lab: { type: ObjectId, ref: 'Lab', required: true },
    code: { type: String, required: true, unique: true }, // MT-0012
    equipment: { type: ObjectId, ref: 'Equipment', required: true },
    type: { type: String, enum: ['preventive', 'corrective', 'calibration'], default: 'corrective' },
    priority: { type: String, enum: ['low', 'medium', 'high', 'critical'], default: 'medium' },
    status: { type: String, enum: ['open', 'in_progress', 'waiting_parts', 'resolved'], default: 'open' },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    reportedBy: { type: ObjectId, ref: 'User' },
    assignedTo: { type: ObjectId, ref: 'User' },
    blocksEquipment: { type: Boolean, default: false },
    resolution: String,
    resolvedAt: Date,
    dueAt: Date,
  },
  { timestamps: true },
);
ticketSchema.index({ lab: 1, status: 1 });
export const MaintenanceTicket = model('MaintenanceTicket', ticketSchema);
