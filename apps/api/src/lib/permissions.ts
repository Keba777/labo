/**
 * Permission-based RBAC. Roles are just named bundles of permissions and
 * are scoped per lab (a user can be a manager in one lab and a student in another).
 * Code always checks permissions, never role names.
 */
export const ROLES = ['admin', 'manager', 'technician', 'researcher', 'student', 'auditor'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABEL: Record<Role, string> = {
  admin: 'Administrator',
  manager: 'Lab manager',
  technician: 'Technician',
  researcher: 'Researcher',
  student: 'Student',
  auditor: 'Auditor',
};

const READ = [
  'equipment:read',
  'booking:read',
  'training:read',
  'inventory:read',
  'sample:read',
  'project:read',
] as const;

export const ROLE_PERMS: Record<Role, readonly string[]> = {
  admin: ['*'],
  manager: [
    ...READ,
    'lab:manage',
    'users:read',
    'users:invite',
    'users:manage',
    'equipment:write',
    'booking:create',
    'booking:approve',
    'booking:manage',
    'booking:bypass-rules',
    'training:certify',
    'inventory:write',
    'inventory:consume',
    'sample:write',
    'project:write',
    'maintenance:read',
    'maintenance:report',
    'maintenance:write',
    'incident:read',
    'incident:write',
    'incident:manage',
    'report:read',
    'audit:read',
  ],
  technician: [
    ...READ,
    'users:read',
    'equipment:write',
    'booking:create',
    'inventory:write',
    'inventory:consume',
    'sample:write',
    'maintenance:read',
    'maintenance:report',
    'maintenance:write',
    'incident:read',
    'incident:write',
    'report:read',
  ],
  researcher: [
    ...READ,
    'users:read',
    'booking:create',
    'inventory:consume',
    'sample:write',
    'project:write',
    'maintenance:read',
    'maintenance:report',
    'incident:read',
    'incident:write',
  ],
  student: [...READ, 'booking:create', 'maintenance:report', 'incident:write'],
  auditor: [...READ, 'users:read', 'maintenance:read', 'incident:read', 'report:read', 'audit:read'],
};

export function can(role: Role | undefined, perm: string): boolean {
  if (!role) return false;
  const perms = ROLE_PERMS[role];
  return perms.includes('*') || perms.includes(perm);
}

export function permsFor(role: Role): string[] {
  if (ROLE_PERMS[role].includes('*')) {
    return Array.from(new Set(Object.values(ROLE_PERMS).flat().filter((p) => p !== '*')));
  }
  return [...ROLE_PERMS[role]];
}
