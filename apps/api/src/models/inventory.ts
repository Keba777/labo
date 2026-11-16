import { Schema, model } from 'mongoose';

const { ObjectId } = Schema.Types;

/** GHS hazard classes (pictogram codes GHS01..GHS09). */
export const GHS = ['GHS01', 'GHS02', 'GHS03', 'GHS04', 'GHS05', 'GHS06', 'GHS07', 'GHS08', 'GHS09'] as const;

/** Storage classes used for incompatibility warnings. */
export const STORAGE_CLASS = ['general', 'flammable', 'oxidizer', 'corrosive-acid', 'corrosive-base', 'toxic', 'biological', 'cold'] as const;

/** Pairs that must not share a storage unit. */
export const INCOMPATIBLE: [string, string][] = [
  ['flammable', 'oxidizer'],
  ['corrosive-acid', 'corrosive-base'],
  ['oxidizer', 'corrosive-base'],
  ['flammable', 'corrosive-acid'],
];

const itemSchema = new Schema(
  {
    lab: { type: ObjectId, ref: 'Lab', required: true },
    sku: { type: String, required: true, unique: true }, // LB-IN-0042
    name: { type: String, required: true, trim: true },
    category: { type: String, enum: ['chemical', 'reagent', 'consumable', 'biological', 'kit'], default: 'chemical' },
    casNumber: { type: String, default: '' },
    catalogNo: { type: String, default: '' },
    supplier: { type: String, default: '' },
    unit: { type: String, default: 'mL' },
    unitCost: { type: Number, default: 0 },
    hazards: { type: [String], enum: GHS, default: [] },
    storageClass: { type: String, enum: STORAGE_CLASS, default: 'general' },
    storageNote: { type: String, default: '' },
    reorderLevel: { type: Number, default: 0 },
    quantity: { type: Number, default: 0 }, // denormalized sum of lots, recomputed from the ledger
    deletedAt: Date,
  },
  { timestamps: true },
);
itemSchema.index({ lab: 1, category: 1 });
itemSchema.index({ name: 'text', casNumber: 'text', catalogNo: 'text' });
export const InventoryItem = model('InventoryItem', itemSchema);

const lotSchema = new Schema(
  {
    lab: { type: ObjectId, ref: 'Lab', required: true },
    item: { type: ObjectId, ref: 'InventoryItem', required: true },
    lotNumber: { type: String, required: true },
    quantity: { type: Number, required: true, min: 0 },
    initialQuantity: { type: Number, required: true },
    location: { type: ObjectId, ref: 'Location' },
    receivedAt: { type: Date, default: Date.now },
    openedAt: Date,
    expiresAt: Date,
    status: { type: String, enum: ['active', 'empty', 'disposed'], default: 'active' },
  },
  { timestamps: true },
);
lotSchema.index({ item: 1, status: 1 });
lotSchema.index({ lab: 1, expiresAt: 1 });
export const InventoryLot = model('InventoryLot', lotSchema);

/** Append-only stock ledger. Quantities are always derived from movements. */
const movementSchema = new Schema(
  {
    lab: { type: ObjectId, ref: 'Lab', required: true },
    item: { type: ObjectId, ref: 'InventoryItem', required: true },
    lot: { type: ObjectId, ref: 'InventoryLot', required: true },
    type: { type: String, enum: ['receive', 'consume', 'dispose', 'adjust', 'transfer'], required: true },
    quantity: { type: Number, required: true }, // signed delta
    balanceAfter: { type: Number, required: true },
    user: { type: ObjectId, ref: 'User' },
    project: { type: ObjectId, ref: 'Project' },
    note: { type: String, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);
movementSchema.index({ item: 1, createdAt: -1 });
movementSchema.index({ lab: 1, createdAt: -1 });
export const StockMovement = model('StockMovement', movementSchema);
