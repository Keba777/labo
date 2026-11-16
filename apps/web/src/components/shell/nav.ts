import {
  Broadcast,
  CalendarBlank,
  Certificate,
  ChartLineUp,
  Flask,
  FirstAidKit,
  GearSix,
  type Icon,
  Microscope,
  Notebook,
  Package,
  ShieldCheck,
  SquaresFour,
  TestTube,
  UsersThree,
  Wrench,
} from '@phosphor-icons/react';

export interface NavItem {
  href: string;
  label: string;
  icon: Icon;
  perm?: string;
  key?: string; // keyboard shortcut after pressing G
}

export const NAV: { section: string; items: NavItem[] }[] = [
  {
    section: 'Overview',
    items: [
      { href: '/dashboard', label: 'Dashboard', icon: SquaresFour, key: 'D' },
      { href: '/board', label: 'Live board', icon: Broadcast, key: 'L' },
    ],
  },
  {
    section: 'Bench',
    items: [
      { href: '/bookings', label: 'Bookings', icon: CalendarBlank, perm: 'booking:read', key: 'B' },
      { href: '/equipment', label: 'Instruments', icon: Microscope, perm: 'equipment:read', key: 'I' },
      { href: '/inventory', label: 'Inventory', icon: Flask, perm: 'inventory:read', key: 'C' },
      { href: '/samples', label: 'Samples', icon: TestTube, perm: 'sample:read', key: 'S' },
      { href: '/storage', label: 'Storage', icon: Package, perm: 'sample:read', key: 'F' },
      { href: '/projects', label: 'Projects', icon: Notebook, perm: 'project:read', key: 'P' },
    ],
  },
  {
    section: 'Compliance',
    items: [
      { href: '/training', label: 'Training', icon: Certificate, perm: 'training:read', key: 'T' },
      { href: '/maintenance', label: 'Maintenance', icon: Wrench, perm: 'maintenance:report', key: 'M' },
      { href: '/incidents', label: 'Incidents', icon: FirstAidKit, perm: 'incident:write' },
      { href: '/reports', label: 'Reports', icon: ChartLineUp, perm: 'report:read', key: 'R' },
      { href: '/audit', label: 'Audit trail', icon: ShieldCheck, perm: 'audit:read', key: 'A' },
    ],
  },
  {
    section: 'Lab',
    items: [
      { href: '/people', label: 'People', icon: UsersThree, perm: 'users:read' },
      { href: '/settings', label: 'Settings', icon: GearSix },
    ],
  },
];
