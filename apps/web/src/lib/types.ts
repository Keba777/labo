export type Role = 'admin' | 'manager' | 'technician' | 'researcher' | 'student' | 'auditor';

export interface LabMembership {
  id: string;
  name: string;
  code: string;
  department: string;
  coverImage: string;
  role: Role;
  roleLabel: string;
  permissions: string[];
}

export interface Me {
  user: { id: string; name: string; email: string; title: string; phone: string; isSuperAdmin: boolean; reliability: number; notificationPrefs?: { email: boolean } };
  labs: LabMembership[];
}

export type EquipmentStatus = 'available' | 'in_use' | 'maintenance' | 'out_of_service' | 'retired';
export type BookingStatus = 'pending' | 'approved' | 'rejected' | 'checked_in' | 'completed' | 'cancelled' | 'no_show';

export interface Ref {
  _id: string;
  name: string;
}

export interface Equipment {
  _id: string;
  name: string;
  model: string;
  manufacturer: string;
  category: string;
  serialNo: string;
  assetTag: string;
  description: string;
  image: string;
  status: EquipmentStatus;
  location?: { _id: string; name: string; path: string; safetyLevel?: string; ppe?: string[] };
  bookingRules: {
    minMinutes: number;
    maxMinutes: number;
    maxDaysAhead: number;
    requiresApproval: boolean;
    requiresCertification: boolean;
    bufferMinutes: number;
    costPerHour: number;
  };
  training: { sopTitle: string; validityDays: number };
  calibration?: { intervalDays: number; lastAt?: string; nextDueAt?: string };
  usageMinutes: number;
  myCertificationExpiresAt?: string | null;
  calibrationOverdue?: boolean;
}

export interface Booking {
  _id: string;
  equipment: { _id: string; name: string; assetTag: string; category: string; image?: string };
  user: { _id: string; name: string; email?: string; reliability?: number };
  project?: { _id: string; code: string; name: string };
  start: string;
  end: string;
  status: BookingStatus;
  purpose: string;
  seriesId?: string;
  checkedInAt?: string;
  checkedOutAt?: string;
  decisionNote?: string;
  cancelReason?: string;
}

export interface InventoryItem {
  _id: string;
  sku: string;
  name: string;
  category: string;
  casNumber: string;
  catalogNo: string;
  supplier: string;
  unit: string;
  unitCost: number;
  hazards: string[];
  storageClass: string;
  storageNote: string;
  reorderLevel: number;
  quantity: number;
  lots?: number;
  nextExpiry?: string | null;
  low?: boolean;
}

export interface Lot {
  _id: string;
  lotNumber: string;
  quantity: number;
  initialQuantity: number;
  expiresAt?: string;
  openedAt?: string;
  receivedAt: string;
  status: 'active' | 'empty' | 'disposed';
  location?: { _id: string; name: string; path: string };
}

export interface Sample {
  _id: string;
  code: string;
  name: string;
  type: string;
  source: string;
  status: 'stored' | 'in_use' | 'depleted' | 'disposed' | 'shipped';
  volume?: number;
  unit: string;
  box?: { _id: string; name: string; path: string; grid?: { rows: number; cols: number } };
  row?: number;
  col?: number;
  position?: string | null;
  project?: { _id: string; code: string; name: string };
  owner?: Ref;
  collectedBy?: Ref;
  collectedAt?: string;
  parent?: { _id: string; code: string; type: string };
  notes: string;
  tags: string[];
  createdAt: string;
}

export interface Location {
  _id: string;
  parent: string | null;
  type: 'room' | 'storage' | 'shelf' | 'rack' | 'box';
  name: string;
  path: string;
  grid?: { rows: number; cols: number };
  conditions?: { tempC?: number; kind?: string };
  safetyLevel?: string;
  ppe?: string[];
  used?: number;
}

export interface Notification {
  _id: string;
  type: string;
  title: string;
  body: string;
  link: string;
  tone: 'info' | 'success' | 'warning' | 'danger';
  readAt?: string;
  createdAt: string;
}

export interface Ticket {
  _id: string;
  code: string;
  equipment: { _id: string; name: string; assetTag: string; status: EquipmentStatus };
  type: 'preventive' | 'corrective' | 'calibration';
  priority: 'low' | 'medium' | 'high' | 'critical';
  status: 'open' | 'in_progress' | 'waiting_parts' | 'resolved';
  title: string;
  description: string;
  reportedBy?: Ref;
  assignedTo?: Ref;
  blocksEquipment: boolean;
  resolution?: string;
  dueAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  _id: string;
  code: string;
  name: string;
  summary: string;
  lead: Ref & { title?: string };
  members: (Ref & { title?: string })[];
  status: 'planning' | 'active' | 'paused' | 'completed';
  startDate?: string;
  endDate?: string;
  budget: number;
  funding: string;
  samples?: number;
}

export interface Person {
  id: string;
  name: string;
  email: string;
  title: string;
  status: 'active' | 'invited' | 'suspended';
  role: Role;
  roleLabel: string;
  reliability: number;
  lastLoginAt?: string;
  certifications: number;
}
