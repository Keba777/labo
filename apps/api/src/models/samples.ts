import { Schema, model } from 'mongoose';

const { ObjectId } = Schema.Types;

export const SAMPLE_STATUS = ['stored', 'in_use', 'depleted', 'disposed', 'shipped'] as const;

const sampleSchema = new Schema(
  {
    lab: { type: ObjectId, ref: 'Lab', required: true },
    code: { type: String, required: true, unique: true }, // LB-2026-000123
    name: { type: String, default: '' },
    type: { type: String, required: true }, // DNA, RNA, serum, soil, cell line …
    source: { type: String, default: '' },
    project: { type: ObjectId, ref: 'Project' },
    collectedAt: Date,
    collectedBy: { type: ObjectId, ref: 'User' },
    owner: { type: ObjectId, ref: 'User' },
    volume: Number,
    unit: { type: String, default: 'µL' },
    status: { type: String, enum: SAMPLE_STATUS, default: 'stored' },
    box: { type: ObjectId, ref: 'Location' },
    row: Number,
    col: Number,
    parent: { type: ObjectId, ref: 'Sample' },
    notes: { type: String, default: '' },
    tags: { type: [String], default: [] },
  },
  { timestamps: true },
);
// One sample per box cell — the database enforces it, not just the UI.
sampleSchema.index(
  { box: 1, row: 1, col: 1 },
  { unique: true, partialFilterExpression: { box: { $type: 'objectId' }, status: { $in: ['stored', 'in_use'] } } },
);
sampleSchema.index({ lab: 1, status: 1 });
sampleSchema.index({ parent: 1 });
export const Sample = model('Sample', sampleSchema);

const custodySchema = new Schema(
  {
    sample: { type: ObjectId, ref: 'Sample', required: true, index: true },
    action: { type: String, enum: ['registered', 'moved', 'aliquoted', 'checked_out', 'returned', 'disposed', 'updated'], required: true },
    from: String,
    to: String,
    user: { type: ObjectId, ref: 'User' },
    note: String,
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
export const CustodyEvent = model('CustodyEvent', custodySchema);
