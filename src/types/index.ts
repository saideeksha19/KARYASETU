export type Role = 'admin' | 'manager' | 'employee';

export type ThemeMode = 'light' | 'dark';

export type BackendStatus = 'checking' | 'connected' | 'offline';

export type Tone =
  | 'indigo'
  | 'violet'
  | 'teal'
  | 'amber'
  | 'rose'
  | 'success'
  | 'neutral';

export interface SessionUser {
  id: number;
  fullName: string;
  email: string;
  role: Role;
  employeeId: number | null;
  departmentId: number | null;
}

export interface Kpi {
  id: string;
  label: string;
  value: number;
  suffix?: string;
  prefix?: string;
  decimals?: number;
  delta: string;
  deltaLabel: string;
  trend: number[];
  tone: Tone;
  note: string;
}

export interface Department {
  id: string;
  name: string;
  code: string;
  headcount: number;
  active: number;
  onLeave: number;
  utilization: number;
  coverage: number;
  openRoles: number;
  goals: number;
  recognition: number;
}

export interface Employee {
  id: number;
  code: string;
  name: string;
  email: string;
  department: string;
  departmentCode: string;
  title: string;
  location: string;
  status: 'active' | 'on_leave';
  tenure: string;
  capacity: number;
  utilization: number;
  skills: string[];
  manager: string;
  joined: string;
  tone: Tone;
}

export interface SkillGap {
  id: string;
  skill: string;
  category: string;
  coverage: number;
  target: number;
  gap: number;
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
  departments: number;
  holders: number;
}

export interface SkillBar {
  skill: string;
  category: string;
  coverage: number;
  holders: number;
  proficiency: number;
}

export interface GrowthGoal {
  id: string;
  title: string;
  owner: string;
  ownerCode: string;
  department: string;
  progress: number;
  status: 'not_started' | 'in_progress' | 'completed' | 'paused';
  due: string;
  targetSkill: string;
  milestonesDone: number;
  milestonesTotal: number;
  tone: Tone;
}

export interface Milestone {
  id: string;
  title: string;
  detail: string;
  date: string;
  complete: boolean;
}

export interface WorkloadDepartment {
  department: string;
  code: string;
  headcount: number;
  capacity: number;
  assigned: number;
  utilization: number;
  overallocated: number;
  balanced: number;
  underutilized: number;
}

export interface TeamLoad {
  name: string;
  role: string;
  department: string;
  hours: number;
  capacity: number;
  status: 'Overallocated' | 'Balanced' | 'Underutilized';
  tone: Tone;
}

export interface Opportunity {
  id: string;
  title: string;
  type: 'Role' | 'Project' | 'Mentorship';
  department: string;
  departmentCode: string;
  description: string;
  weeklyHours: number;
  matchScore: number;
  candidates: number;
  requiredSkills: string[];
  missingSkills: string[];
  fit: {
    skills: number;
    capacity: number;
    growth: number;
  };
  status: 'Open' | 'Filled';
  posted: string;
  tone: Tone;
}

export interface Recognition {
  id: string;
  recipient: string;
  recipientCode: string;
  department: string;
  category:
    | 'delivery_impact'
    | 'technical_craft'
    | 'collaboration'
    | 'mentorship'
    | 'innovation';
  title: string;
  message: string;
  nominator: string;
  time: string;
  reactions: number;
  tone: Tone;
}

export interface AuditEvent {
  id: string;
  time: string;
  actor: string;
  actorRole: Role;
  action:
    | 'create'
    | 'update'
    | 'archive'
    | 'restore'
    | 'delete'
    | 'moderate'
    | 'login'
    | 'bootstrap'
    | 'logout';
  entityType: string;
  entityLabel: string;
  summary: string;
  severity: 'info' | 'notice' | 'sensitive';
}

export interface NotificationItem {
  id: string;
  title: string;
  detail: string;
  time: string;
  unread: boolean;
  tone: Tone;
  category: 'workforce' | 'growth' | 'recognition' | 'workload';
}

export interface ActivityItem {
  id: string;
  actor: string;
  action: string;
  target: string;
  time: string;
  tone: Tone;
}

export interface CheckinWeek {
  week: string;
  participation: number;
  energy: number;
  overtime: number;
}

export interface HeadcountPoint {
  month: string;
  headcount: number;
  plan: number;
}

export interface SkillCategorySlice {
  name: string;
  value: number;
  color: string;
}

export interface HeatmapRow {
  department: string;
  code: string;
  values: number[];
}

export interface RecognitionMonth {
  month: string;
  count: number;
}

export interface TopRecognized {
  name: string;
  department: string;
  count: number;
  tone: Tone;
}

export interface OpportunityTypeSlice {
  name: string;
  value: number;
  color: string;
}

export interface OverviewSnapshot {
  kpis: Kpi[];
  headcount: HeadcountPoint[];
  departments: Department[];
  skillCategories: SkillCategorySlice[];
  skillRadar: {
    axes: string[];
    team: number[];
    target: number[];
  };
  workloadSplit: {
    overallocated: number;
    balanced: number;
    underutilized: number;
  };
  recognition: Recognition[];
  opportunities: Opportunity[];
  activity: ActivityItem[];
}
