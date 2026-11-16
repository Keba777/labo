import { Schema, model } from 'mongoose';

const { ObjectId } = Schema.Types;

const projectSchema = new Schema(
  {
    lab: { type: ObjectId, ref: 'Lab', required: true },
    code: { type: String, required: true, unique: true }, // PRJ-007
    name: { type: String, required: true },
    summary: { type: String, default: '' },
    lead: { type: ObjectId, ref: 'User', required: true },
    members: [{ type: ObjectId, ref: 'User' }],
    status: { type: String, enum: ['planning', 'active', 'paused', 'completed'], default: 'active' },
    startDate: Date,
    endDate: Date,
    budget: { type: Number, default: 0 },
    funding: { type: String, default: '' },
  },
  { timestamps: true },
);
projectSchema.index({ lab: 1, status: 1 });
export const Project = model('Project', projectSchema);

const noteSchema = new Schema(
  {
    project: { type: ObjectId, ref: 'Project', required: true, index: true },
    author: { type: ObjectId, ref: 'User', required: true },
    title: { type: String, required: true },
    body: { type: String, default: '' },
    samples: [{ type: ObjectId, ref: 'Sample' }],
    equipment: [{ type: ObjectId, ref: 'Equipment' }],
  },
  { timestamps: true },
);
export const ProjectNote = model('ProjectNote', noteSchema);

const incidentSchema = new Schema(
  {
    lab: { type: ObjectId, ref: 'Lab', required: true },
    code: { type: String, required: true, unique: true }, // INC-0004
    location: { type: ObjectId, ref: 'Location' },
    type: { type: String, enum: ['spill', 'injury', 'exposure', 'fire', 'equipment', 'near_miss', 'other'], required: true },
    severity: { type: String, enum: ['minor', 'moderate', 'major', 'critical'], default: 'minor' },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    occurredAt: { type: Date, default: Date.now },
    reportedBy: { type: ObjectId, ref: 'User' },
    status: { type: String, enum: ['open', 'investigating', 'closed'], default: 'open' },
    actions: [
      {
        text: String,
        done: { type: Boolean, default: false },
        by: { type: ObjectId, ref: 'User' },
        at: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true },
);
incidentSchema.index({ lab: 1, occurredAt: -1 });
export const Incident = model('Incident', incidentSchema);
