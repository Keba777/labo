import type { Role } from './types';

export const CATEGORY_LABEL: Record<string, string> = { chemical: 'Chemical', reagent: 'Reagent', consumable: 'Consumable', biological: 'Biological', kit: 'Kit' };

export const STORAGE_LABEL: Record<string, string> = {
  general: 'General',
  flammable: 'Flammable',
  oxidizer: 'Oxidizer',
  'corrosive-acid': 'Corrosive · acid',
  'corrosive-base': 'Corrosive · base',
  toxic: 'Toxic',
  biological: 'Biological',
  cold: 'Cold chain',
};

export const ROLE_OPTIONS: { value: Role; label: string; hint: string }[] = [
  { value: 'student', label: 'Student', hint: 'Books certified instruments, logs usage' },
  { value: 'researcher', label: 'Researcher', hint: 'Plus projects, samples and reagents' },
  { value: 'technician', label: 'Lab technician', hint: 'Maintenance, stock, calibration' },
  { value: 'manager', label: 'Lab manager', hint: 'Approvals, training, people, settings' },
  { value: 'auditor', label: 'Auditor', hint: 'Read-only, including the audit trail' },
  { value: 'admin', label: 'Administrator', hint: 'Everything' },
];
