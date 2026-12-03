import {
  Activity,
  Award,
  Compass,
  LayoutDashboard,
  Network,
  ShieldCheck,
  Sprout,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import type { Role } from '../types';

export type ModuleKey =
  | 'overview'
  | 'directory'
  | 'skills'
  | 'growth'
  | 'workload'
  | 'opportunities'
  | 'recognition'
  | 'audit';

export type ModuleGroup = 'Workspace' | 'Intelligence' | 'Governance';

export interface ModuleDefinition {
  key: ModuleKey;
  path: string;
  label: string;
  shortLabel: string;
  description: string;
  group: ModuleGroup;
  icon: LucideIcon;
  roles: Role[];
  badge?: string;
  shortcut?: string;
}

export const MODULES: ModuleDefinition[] = [
  {
    key: 'overview',
    path: '/dashboard',
    label: 'Overview',
    shortLabel: 'Overview',
    description: 'A calm, complete view of workforce health, skills and momentum.',
    group: 'Workspace',
    icon: LayoutDashboard,
    roles: ['admin', 'manager', 'employee'],
    shortcut: 'G O',
  },
  {
    key: 'directory',
    path: '/directory',
    label: 'Employee Directory',
    shortLabel: 'Directory',
    description: 'People, roles, capacity and department context in one place.',
    group: 'Workspace',
    icon: UsersRound,
    roles: ['admin', 'manager'],
    shortcut: 'G D',
  },
  {
    key: 'skills',
    path: '/skills',
    label: 'Skills Intelligence',
    shortLabel: 'Skills',
    description: 'Coverage, distribution and the gaps that matter most.',
    group: 'Intelligence',
    icon: Network,
    roles: ['admin', 'manager', 'employee'],
    shortcut: 'G S',
  },
  {
    key: 'growth',
    path: '/growth',
    label: 'Growth Plans',
    shortLabel: 'Growth',
    description: 'Goals, milestones and the journeys behind them.',
    group: 'Intelligence',
    icon: Sprout,
    roles: ['admin', 'manager', 'employee'],
    badge: '14',
    shortcut: 'G G',
  },
  {
    key: 'workload',
    path: '/workload',
    label: 'Workload Pulse',
    shortLabel: 'Workload',
    description: 'Capacity, balance and aggregate wellbeing signals.',
    group: 'Intelligence',
    icon: Activity,
    roles: ['admin', 'manager', 'employee'],
    shortcut: 'G W',
  },
  {
    key: 'opportunities',
    path: '/opportunities',
    label: 'Opportunity Matcher',
    shortLabel: 'Opportunities',
    description: 'Explainable matches between people, projects and roles.',
    group: 'Intelligence',
    icon: Compass,
    roles: ['admin', 'manager', 'employee'],
    badge: '9',
    shortcut: 'G M',
  },
  {
    key: 'recognition',
    path: '/recognition',
    label: 'Recognition Hub',
    shortLabel: 'Recognition',
    description: 'Visible contribution, thoughtful recognition and momentum.',
    group: 'Intelligence',
    icon: Award,
    roles: ['admin', 'manager', 'employee'],
    shortcut: 'G R',
  },
  {
    key: 'audit',
    path: '/audit',
    label: 'Audit History',
    shortLabel: 'Audit',
    description: 'Append-only governance history with sensitive payloads redacted.',
    group: 'Governance',
    icon: ShieldCheck,
    roles: ['admin'],
    shortcut: 'G A',
  },
];

export const MODULE_GROUPS: ModuleGroup[] = [
  'Workspace',
  'Intelligence',
  'Governance',
];

export function getModuleByPath(path: string): ModuleDefinition {
  return MODULES.find((module) => module.path === path) ?? MODULES[0];
}

export function getModuleByKey(key: ModuleKey): ModuleDefinition {
  return MODULES.find((module) => module.key === key) ?? MODULES[0];
}

export function canAccess(module: ModuleDefinition, role: Role): boolean {
  return module.roles.includes(role);
}

export function allowedModules(role: Role): ModuleDefinition[] {
  return MODULES.filter((module) => canAccess(module, role));
}

export function firstAllowedPath(role: Role): string {
  return allowedModules(role)[0]?.path ?? '/';
}
