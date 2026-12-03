/**
 * PREVIEW DATASET — NOT LIVE PRODUCTION DATA.
 *
 * The Step 11 foundation renders these values only when the API is unavailable
 * or a module has not yet been wired to its endpoint. Every surface that uses
 * this file must carry a visible "Sample data" label.
 */

import type {
  ActivityItem,
  AuditEvent,
  CheckinWeek,
  Department,
  Employee,
  GrowthGoal,
  HeadcountPoint,
  HeatmapRow,
  Kpi,
  Milestone,
  NotificationItem,
  Opportunity,
  OpportunityTypeSlice,
  OverviewSnapshot,
  Recognition,
  RecognitionMonth,
  Role,
  SessionUser,
  SkillBar,
  SkillCategorySlice,
  SkillGap,
  TeamLoad,
  TopRecognized,
  WorkloadDepartment,
} from '../types';

function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 60 * 60 * 1000).toISOString();
}

export const PREVIEW_NOTICE =
  'Preview environment — all figures on this screen are sample data, not live records.';

export const PREVIEW_ROLES: Array<{
  role: Role;
  label: string;
  detail: string;
}> = [
  { role: 'admin', label: 'Administrator', detail: 'Full workforce, audit and configuration access' },
  { role: 'manager', label: 'Manager', detail: 'Department-scoped workforce and workload access' },
  { role: 'employee', label: 'Employee', detail: 'Personal growth, workload and opportunity access' },
];

export const PREVIEW_USER: SessionUser = {
  id: 1,
  fullName: 'Aarav Mehta',
  email: 'aarav.mehta@karyasetu.com',
  role: 'admin',
  employeeId: 1,
  departmentId: 1,
};

export const KPIS: Kpi[] = [
  {
    id: 'workforce',
    label: 'Total workforce',
    value: 248,
    delta: '+12',
    deltaLabel: 'since last quarter',
    trend: [212, 214, 218, 221, 225, 228, 231, 235, 238, 241, 244, 248],
    tone: 'indigo',
    note: '236 active · 12 on leave · 9 archived excluded',
  },
  {
    id: 'coverage',
    label: 'Skills coverage',
    value: 78.4,
    suffix: '%',
    decimals: 1,
    delta: '+4.2 pts',
    deltaLabel: 'against department targets',
    trend: [70.1, 71.4, 72.2, 73.8, 74.1, 75.6, 76.2, 76.9, 77.1, 77.8, 78.1, 78.4],
    tone: 'teal',
    note: '42 catalog skills · 1,284 assignments',
  },
  {
    id: 'goals',
    label: 'Goal completion',
    value: 64,
    suffix: '%',
    delta: '+6.0 pts',
    deltaLabel: 'year to date',
    trend: [48, 50, 53, 54, 56, 57, 59, 60, 61, 62, 63, 64],
    tone: 'violet',
    note: '183 of 286 goals complete · 14 overdue',
  },
  {
    id: 'utilization',
    label: 'Capacity utilization',
    value: 82,
    suffix: '%',
    delta: '+1.8 pts',
    deltaLabel: 'vs. previous 30 days',
    trend: [78, 79, 81, 80, 82, 83, 81, 82, 84, 83, 82, 82],
    tone: 'amber',
    note: '8,136 assigned hours of 9,920 available',
  },
];

export const HEADCOUNT: HeadcountPoint[] = [
  { month: 'Jan', headcount: 212, plan: 210 },
  { month: 'Feb', headcount: 214, plan: 216 },
  { month: 'Mar', headcount: 218, plan: 220 },
  { month: 'Apr', headcount: 221, plan: 224 },
  { month: 'May', headcount: 225, plan: 228 },
  { month: 'Jun', headcount: 228, plan: 232 },
  { month: 'Jul', headcount: 231, plan: 236 },
  { month: 'Aug', headcount: 235, plan: 240 },
  { month: 'Sep', headcount: 238, plan: 244 },
  { month: 'Oct', headcount: 241, plan: 248 },
  { month: 'Nov', headcount: 244, plan: 252 },
  { month: 'Dec', headcount: 248, plan: 256 },
];

export const DEPARTMENTS: Department[] = [
  {
    id: 'eng',
    name: 'Engineering',
    code: 'ENG',
    headcount: 86,
    active: 82,
    onLeave: 4,
    utilization: 88,
    coverage: 82,
    openRoles: 7,
    goals: 92,
    recognition: 48,
  },
  {
    id: 'product',
    name: 'Product & Design',
    code: 'PD',
    headcount: 42,
    active: 40,
    onLeave: 2,
    utilization: 79,
    coverage: 76,
    openRoles: 3,
    goals: 48,
    recognition: 26,
  },
  {
    id: 'data',
    name: 'Data & AI',
    code: 'DAI',
    headcount: 36,
    active: 35,
    onLeave: 1,
    utilization: 84,
    coverage: 88,
    openRoles: 2,
    goals: 41,
    recognition: 23,
  },
  {
    id: 'gtm',
    name: 'Go-to-Market',
    code: 'GTM',
    headcount: 44,
    active: 41,
    onLeave: 3,
    utilization: 91,
    coverage: 68,
    openRoles: 4,
    goals: 39,
    recognition: 19,
  },
  {
    id: 'people',
    name: 'People Operations',
    code: 'PPL',
    headcount: 22,
    active: 21,
    onLeave: 1,
    utilization: 67,
    coverage: 72,
    openRoles: 1,
    goals: 22,
    recognition: 8,
  },
  {
    id: 'finance',
    name: 'Finance',
    code: 'FIN',
    headcount: 18,
    active: 17,
    onLeave: 1,
    utilization: 73,
    coverage: 65,
    openRoles: 0,
    goals: 18,
    recognition: 4,
  },
];

export const WORKFORCE_SPLIT = {
  active: 236,
  onLeave: 12,
  archivedExcluded: 9,
  newHires: 18,
  attrition: 6,
};

export const SKILL_CATEGORIES: SkillCategorySlice[] = [
  { name: 'Engineering', value: 34, color: '#6366f1' },
  { name: 'Data & AI', value: 22, color: '#8b5cf6' },
  { name: 'Product', value: 16, color: '#14b8a6' },
  { name: 'Design', value: 12, color: '#f59e0b' },
  { name: 'Leadership', value: 9, color: '#f43f5e' },
  { name: 'Operations', value: 7, color: '#64748b' },
];

export const SKILL_RADAR = {
  axes: ['Engineering', 'Product', 'Design', 'Data & AI', 'Leadership', 'Operations'],
  team: [82, 74, 69, 88, 61, 72],
  target: [85, 80, 78, 90, 75, 80],
};

export const SKILL_GAPS: SkillGap[] = [
  {
    id: 'sg-1',
    skill: 'PostgreSQL performance',
    category: 'Engineering',
    coverage: 57,
    target: 75,
    gap: 18,
    severity: 'High',
    departments: 3,
    holders: 34,
  },
  {
    id: 'sg-2',
    skill: 'Kubernetes operations',
    category: 'Engineering',
    coverage: 48,
    target: 70,
    gap: 22,
    severity: 'Critical',
    departments: 2,
    holders: 21,
  },
  {
    id: 'sg-3',
    skill: 'Product discovery',
    category: 'Product',
    coverage: 54,
    target: 80,
    gap: 26,
    severity: 'Critical',
    departments: 2,
    holders: 26,
  },
  {
    id: 'sg-4',
    skill: 'People leadership',
    category: 'Leadership',
    coverage: 44,
    target: 75,
    gap: 31,
    severity: 'High',
    departments: 4,
    holders: 18,
  },
  {
    id: 'sg-5',
    skill: 'Data modeling',
    category: 'Data & AI',
    coverage: 56,
    target: 90,
    gap: 34,
    severity: 'High',
    departments: 2,
    holders: 22,
  },
  {
    id: 'sg-6',
    skill: 'Accessibility engineering',
    category: 'Design',
    coverage: 47,
    target: 85,
    gap: 38,
    severity: 'Medium',
    departments: 3,
    holders: 17,
  },
];

export const SKILL_BARS: SkillBar[] = [
  { skill: 'TypeScript', category: 'Engineering', coverage: 88, holders: 74, proficiency: 4.2 },
  { skill: 'React', category: 'Engineering', coverage: 81, holders: 68, proficiency: 4.0 },
  { skill: 'SQL & analytics', category: 'Data & AI', coverage: 76, holders: 64, proficiency: 3.8 },
  { skill: 'Product strategy', category: 'Product', coverage: 68, holders: 31, proficiency: 3.6 },
  { skill: 'Design systems', category: 'Design', coverage: 64, holders: 27, proficiency: 3.7 },
  { skill: 'Coaching', category: 'Leadership', coverage: 59, holders: 25, proficiency: 3.4 },
];

export const SKILL_HEATMAP: HeatmapRow[] = [
  { department: 'Engineering', code: 'ENG', values: [92, 74, 48, 86, 61] },
  { department: 'Product & Design', code: 'PD', values: [58, 88, 72, 64, 69] },
  { department: 'Data & AI', code: 'DAI', values: [84, 62, 55, 94, 58] },
  { department: 'Go-to-Market', code: 'GTM', values: [42, 71, 88, 52, 74] },
  { department: 'People Operations', code: 'PPL', values: [38, 58, 76, 49, 86] },
  { department: 'Finance', code: 'FIN', values: [31, 54, 68, 57, 72] },
];

export const SKILL_HEATMAP_COLUMNS = [
  'Engineering',
  'Data & AI',
  'Product',
  'Leadership',
  'Operations',
];

export const EMPLOYEES: Employee[] = [
  { id: 1001, code: 'KS-1001', name: 'Aarav Mehta', email: 'aarav.mehta@karyasetu.com', department: 'Engineering', departmentCode: 'ENG', title: 'VP Engineering', location: 'Bengaluru', status: 'active', tenure: '4y 2m', capacity: 40, utilization: 74, skills: ['TypeScript', 'Platform Strategy', 'Coaching'], manager: 'Executive team', joined: '2022-09-12', tone: 'indigo' },
  { id: 1002, code: 'KS-1002', name: 'Maya Iyer', email: 'maya.iyer@karyasetu.com', department: 'Engineering', departmentCode: 'ENG', title: 'Engineering Manager', location: 'Bengaluru', status: 'active', tenure: '3y 1m', capacity: 40, utilization: 86, skills: ['People Leadership', 'React', 'Delivery'], manager: 'Aarav Mehta', joined: '2023-10-03', tone: 'violet' },
  { id: 1003, code: 'KS-1003', name: 'Kabir Shah', email: 'kabir.shah@karyasetu.com', department: 'Engineering', departmentCode: 'ENG', title: 'Staff Backend Engineer', location: 'Pune', status: 'active', tenure: '2y 7m', capacity: 40, utilization: 112, skills: ['PostgreSQL', 'Go', 'Distributed Systems'], manager: 'Maya Iyer', joined: '2024-04-18', tone: 'teal' },
  { id: 1004, code: 'KS-1004', name: 'Zoya Khan', email: 'zoya.khan@karyasetu.com', department: 'Data & AI', departmentCode: 'DAI', title: 'Senior ML Engineer', location: 'Hyderabad', status: 'active', tenure: '1y 9m', capacity: 40, utilization: 94, skills: ['Python', 'Vector Search', 'Evaluation'], manager: 'Rohan Das', joined: '2025-02-10', tone: 'amber' },
  { id: 1005, code: 'KS-1005', name: 'Nisha Rao', email: 'nisha.rao@karyasetu.com', department: 'Engineering', departmentCode: 'ENG', title: 'QA Lead', location: 'Bengaluru', status: 'on_leave', tenure: '3y 5m', capacity: 40, utilization: 0, skills: ['Test Strategy', 'Automation', 'Release'], manager: 'Maya Iyer', joined: '2023-06-05', tone: 'rose' },
  { id: 1006, code: 'KS-1006', name: 'Leela Nair', email: 'leela.nair@karyasetu.com', department: 'Product & Design', departmentCode: 'PD', title: 'Design Systems Lead', location: 'Remote · Kochi', status: 'active', tenure: '2y 2m', capacity: 40, utilization: 82, skills: ['Figma', 'Accessibility', 'Design Systems'], manager: 'Arjun Patel', joined: '2024-09-23', tone: 'violet' },
  { id: 1007, code: 'KS-1007', name: 'Arjun Patel', email: 'arjun.patel@karyasetu.com', department: 'Product & Design', departmentCode: 'PD', title: 'Head of Product', location: 'Mumbai', status: 'active', tenure: '4y 8m', capacity: 40, utilization: 77, skills: ['Product Strategy', 'Discovery', 'Leadership'], manager: 'Executive team', joined: '2022-03-14', tone: 'indigo' },
  { id: 1008, code: 'KS-1008', name: 'Rohan Das', email: 'rohan.das@karyasetu.com', department: 'Data & AI', departmentCode: 'DAI', title: 'Director, Data & AI', location: 'Hyderabad', status: 'active', tenure: '3y 0m', capacity: 40, utilization: 79, skills: ['Data Strategy', 'ML Systems', 'Coaching'], manager: 'Executive team', joined: '2023-11-20', tone: 'teal' },
  { id: 1009, code: 'KS-1009', name: 'Sana Qureshi', email: 'sana.qureshi@karyasetu.com', department: 'Go-to-Market', departmentCode: 'GTM', title: 'Revenue Operations Lead', location: 'Delhi NCR', status: 'active', tenure: '2y 4m', capacity: 40, utilization: 96, skills: ['Revenue Ops', 'Salesforce', 'Forecasting'], manager: 'Tara Joshi', joined: '2024-07-01', tone: 'amber' },
  { id: 1010, code: 'KS-1010', name: 'Vikram Bose', email: 'vikram.bose@karyasetu.com', department: 'Go-to-Market', departmentCode: 'GTM', title: 'Enterprise Account Executive', location: 'Mumbai', status: 'active', tenure: '1y 3m', capacity: 40, utilization: 91, skills: ['Enterprise Sales', 'Negotiation', 'SaaS'], manager: 'Tara Joshi', joined: '2025-08-12', tone: 'rose' },
  { id: 1011, code: 'KS-1011', name: 'Priya Menon', email: 'priya.menon@karyasetu.com', department: 'People Operations', departmentCode: 'PPL', title: 'People Partner', location: 'Bengaluru', status: 'active', tenure: '2y 10m', capacity: 40, utilization: 68, skills: ['Coaching', 'Employee Relations', 'Org Design'], manager: 'Meera Pillai', joined: '2024-01-15', tone: 'violet' },
  { id: 1012, code: 'KS-1012', name: 'Dev Malhotra', email: 'dev.malhotra@karyasetu.com', department: 'Finance', departmentCode: 'FIN', title: 'Finance Manager', location: 'Gurugram', status: 'active', tenure: '3y 2m', capacity: 40, utilization: 76, skills: ['FP&A', 'FinOps', 'Variance Analysis'], manager: 'Aditya Kulkarni', joined: '2023-09-08', tone: 'teal' },
  { id: 1013, code: 'KS-1013', name: 'Anika Sen', email: 'anika.sen@karyasetu.com', department: 'Product & Design', departmentCode: 'PD', title: 'Senior Product Manager', location: 'Remote · Kolkata', status: 'active', tenure: '1y 11m', capacity: 40, utilization: 84, skills: ['Discovery', 'Analytics', 'Experimentation'], manager: 'Arjun Patel', joined: '2024-12-02', tone: 'indigo' },
  { id: 1014, code: 'KS-1014', name: 'Ishaan Verma', email: 'ishaan.verma@karyasetu.com', department: 'Engineering', departmentCode: 'ENG', title: 'Platform Engineer', location: 'Pune', status: 'active', tenure: '1y 5m', capacity: 40, utilization: 103, skills: ['Kubernetes', 'Terraform', 'Observability'], manager: 'Maya Iyer', joined: '2025-06-19', tone: 'amber' },
  { id: 1015, code: 'KS-1015', name: 'Tara Joshi', email: 'tara.joshi@karyasetu.com', department: 'Go-to-Market', departmentCode: 'GTM', title: 'VP Revenue', location: 'Mumbai', status: 'active', tenure: '3y 7m', capacity: 40, utilization: 88, skills: ['Revenue Strategy', 'Leadership', 'GTM'], manager: 'Executive team', joined: '2023-04-11', tone: 'rose' },
  { id: 1016, code: 'KS-1016', name: 'Aditya Kulkarni', email: 'aditya.kulkarni@karyasetu.com', department: 'Finance', departmentCode: 'FIN', title: 'Head of Finance', location: 'Gurugram', status: 'active', tenure: '4y 0m', capacity: 40, utilization: 71, skills: ['Financial Strategy', 'FinOps', 'Governance'], manager: 'Executive team', joined: '2022-11-28', tone: 'indigo' },
  { id: 1017, code: 'KS-1017', name: 'Meera Pillai', email: 'meera.pillai@karyasetu.com', department: 'People Operations', departmentCode: 'PPL', title: 'Head of People', location: 'Bengaluru', status: 'active', tenure: '2y 6m', capacity: 40, utilization: 64, skills: ['Org Design', 'People Analytics', 'Coaching'], manager: 'Executive team', joined: '2024-05-06', tone: 'teal' },
  { id: 1018, code: 'KS-1018', name: 'Rishi Kapoor', email: 'rishi.kapoor@karyasetu.com', department: 'Data & AI', departmentCode: 'DAI', title: 'Analytics Engineer', location: 'Remote · Jaipur', status: 'on_leave', tenure: '1y 8m', capacity: 40, utilization: 0, skills: ['dbt', 'SQL', 'Data Modeling'], manager: 'Rohan Das', joined: '2025-03-17', tone: 'violet' },
];

export const GOALS: GrowthGoal[] = [
  { id: 'g-1', title: 'Lead PostgreSQL performance program', owner: 'Kabir Shah', ownerCode: 'KS-1003', department: 'Engineering', progress: 72, status: 'in_progress', due: '2026-12-18', targetSkill: 'PostgreSQL performance', milestonesDone: 5, milestonesTotal: 8, tone: 'teal' },
  { id: 'g-2', title: 'Ship AI evaluation framework', owner: 'Zoya Khan', ownerCode: 'KS-1004', department: 'Data & AI', progress: 64, status: 'in_progress', due: '2027-01-12', targetSkill: 'Evaluation systems', milestonesDone: 3, milestonesTotal: 6, tone: 'amber' },
  { id: 'g-3', title: 'Design system accessibility audit', owner: 'Leela Nair', ownerCode: 'KS-1006', department: 'Product & Design', progress: 88, status: 'in_progress', due: '2026-12-05', targetSkill: 'Accessibility engineering', milestonesDone: 7, milestonesTotal: 8, tone: 'violet' },
  { id: 'g-4', title: 'Enterprise discovery certification', owner: 'Anika Sen', ownerCode: 'KS-1013', department: 'Product & Design', progress: 100, status: 'completed', due: '2026-11-08', targetSkill: 'Product discovery', milestonesDone: 6, milestonesTotal: 6, tone: 'success' },
  { id: 'g-5', title: 'Coach first-time managers', owner: 'Maya Iyer', ownerCode: 'KS-1002', department: 'Engineering', progress: 46, status: 'in_progress', due: '2026-11-14', targetSkill: 'People leadership', milestonesDone: 4, milestonesTotal: 9, tone: 'rose' },
  { id: 'g-6', title: 'Build FinOps cost model', owner: 'Aditya Kulkarni', ownerCode: 'KS-1016', department: 'Finance', progress: 35, status: 'in_progress', due: '2027-02-28', targetSkill: 'FinOps', milestonesDone: 2, milestonesTotal: 6, tone: 'indigo' },
  { id: 'g-7', title: 'Revenue operations playbook', owner: 'Tara Joshi', ownerCode: 'KS-1015', department: 'Go-to-Market', progress: 58, status: 'in_progress', due: '2026-12-31', targetSkill: 'Revenue Ops', milestonesDone: 5, milestonesTotal: 8, tone: 'amber' },
  { id: 'g-8', title: 'People analytics foundations', owner: 'Meera Pillai', ownerCode: 'KS-1017', department: 'People Operations', progress: 100, status: 'completed', due: '2026-10-30', targetSkill: 'People analytics', milestonesDone: 5, milestonesTotal: 5, tone: 'success' },
];

export const GOAL_STATUS = {
  not_started: 20,
  in_progress: 71,
  paused: 12,
  completed: 183,
  overdue: 14,
};

export const MILESTONES: Milestone[] = [
  { id: 'm-1', title: 'Baseline workload analysis', detail: 'Profiled the 12 slowest production queries.', date: '2026-08-14', complete: true },
  { id: 'm-2', title: 'Index strategy review', detail: 'Validated composite index candidates with the platform team.', date: '2026-09-02', complete: true },
  { id: 'm-3', title: 'Migration rehearsal', detail: 'Ran a zero-downtime rehearsal in staging.', date: '2026-09-26', complete: true },
  { id: 'm-4', title: 'Query plan guardrails', detail: 'Added CI checks for sequential scans.', date: '2026-10-17', complete: true },
  { id: 'm-5', title: 'Team enablement session', detail: 'Shared the tuning playbook with 14 engineers.', date: '2026-11-06', complete: true },
  { id: 'm-6', title: 'Production rollout · phase 1', detail: 'Roll out read-path optimizations.', date: '2026-12-02', complete: false },
  { id: 'm-7', title: 'Production rollout · phase 2', detail: 'Apply write-path and vacuum tuning.', date: '2026-12-11', complete: false },
  { id: 'm-8', title: 'Outcome review', detail: 'Publish p95 and cost impact review.', date: '2026-12-18', complete: false },
];

export const WORKLOAD_DEPARTMENTS: WorkloadDepartment[] = [
  { department: 'Engineering', code: 'ENG', headcount: 86, capacity: 3440, assigned: 3027, utilization: 88, overallocated: 12, balanced: 62, underutilized: 12 },
  { department: 'Product & Design', code: 'PD', headcount: 42, capacity: 1680, assigned: 1327, utilization: 79, overallocated: 6, balanced: 28, underutilized: 8 },
  { department: 'Data & AI', code: 'DAI', headcount: 36, capacity: 1440, assigned: 1210, utilization: 84, overallocated: 5, balanced: 26, underutilized: 5 },
  { department: 'Go-to-Market', code: 'GTM', headcount: 44, capacity: 1760, assigned: 1602, utilization: 91, overallocated: 9, balanced: 29, underutilized: 6 },
  { department: 'People Operations', code: 'PPL', headcount: 22, capacity: 880, assigned: 590, utilization: 67, overallocated: 2, balanced: 15, underutilized: 5 },
  { department: 'Finance', code: 'FIN', headcount: 18, capacity: 720, assigned: 526, utilization: 73, overallocated: 1, balanced: 13, underutilized: 4 },
];

export const WORKLOAD_SPLIT = {
  overallocated: 35,
  balanced: 173,
  underutilized: 40,
  capacity: 9920,
  assigned: 8136,
  participation: 74,
  checkins: 184,
  suppressedWeeks: 0,
};

export const TEAM_LOAD: TeamLoad[] = [
  { name: 'Kabir Shah', role: 'Staff Backend Engineer', department: 'Engineering', hours: 45, capacity: 40, status: 'Overallocated', tone: 'rose' },
  { name: 'Ishaan Verma', role: 'Platform Engineer', department: 'Engineering', hours: 41, capacity: 40, status: 'Overallocated', tone: 'rose' },
  { name: 'Sana Qureshi', role: 'Revenue Operations Lead', department: 'Go-to-Market', hours: 38, capacity: 40, status: 'Balanced', tone: 'teal' },
  { name: 'Leela Nair', role: 'Design Systems Lead', department: 'Product & Design', hours: 33, capacity: 40, status: 'Balanced', tone: 'indigo' },
  { name: 'Aditya Kulkarni', role: 'Head of Finance', department: 'Finance', hours: 28, capacity: 40, status: 'Underutilized', tone: 'amber' },
  { name: 'Meera Pillai', role: 'Head of People', department: 'People Operations', hours: 26, capacity: 40, status: 'Underutilized', tone: 'violet' },
];

export const CHECKIN_WEEKS: CheckinWeek[] = [
  { week: 'W40', participation: 62, energy: 3.4, overtime: 5.2 },
  { week: 'W41', participation: 66, energy: 3.3, overtime: 6.1 },
  { week: 'W42', participation: 64, energy: 3.5, overtime: 5.8 },
  { week: 'W43', participation: 70, energy: 3.6, overtime: 5.1 },
  { week: 'W44', participation: 72, energy: 3.7, overtime: 4.8 },
  { week: 'W45', participation: 69, energy: 3.5, overtime: 5.6 },
  { week: 'W46', participation: 74, energy: 3.8, overtime: 4.4 },
  { week: 'W47', participation: 74, energy: 3.8, overtime: 4.2 },
];

export const OPPORTUNITIES: Opportunity[] = [
  { id: 'o-1', title: 'Staff Data Platform Engineer', type: 'Role', department: 'Engineering', departmentCode: 'ENG', description: 'Own the next phase of the event-driven data platform and mentor the platform guild.', weeklyHours: 8, matchScore: 94, candidates: 6, requiredSkills: ['PostgreSQL', 'Go', 'Event Architecture'], missingSkills: [], fit: { skills: 96, capacity: 82, growth: 91 }, status: 'Open', posted: '3 days ago', tone: 'indigo' },
  { id: 'o-2', title: 'AI Mentor for New Grads', type: 'Mentorship', department: 'Data & AI', departmentCode: 'DAI', description: 'Guide two new graduate engineers through their first production ML systems.', weeklyHours: 4, matchScore: 91, candidates: 4, requiredSkills: ['ML Systems', 'Coaching'], missingSkills: ['Structured Mentorship'], fit: { skills: 88, capacity: 94, growth: 92 }, status: 'Open', posted: '5 days ago', tone: 'violet' },
  { id: 'o-3', title: 'Checkout Reliability Sprint', type: 'Project', department: 'Engineering', departmentCode: 'ENG', description: 'A six-week cross-functional sprint to reduce checkout error budgets.', weeklyHours: 12, matchScore: 86, candidates: 9, requiredSkills: ['React', 'Observability', 'Incident Response'], missingSkills: ['Observability'], fit: { skills: 84, capacity: 76, growth: 97 }, status: 'Open', posted: '1 week ago', tone: 'teal' },
  { id: 'o-4', title: 'Design Systems Guild Lead', type: 'Role', department: 'Product & Design', departmentCode: 'PD', description: 'Lead the design systems guild and raise accessibility coverage across surfaces.', weeklyHours: 6, matchScore: 83, candidates: 5, requiredSkills: ['Design Systems', 'Accessibility'], missingSkills: ['Guild Facilitation'], fit: { skills: 90, capacity: 71, growth: 88 }, status: 'Open', posted: '1 week ago', tone: 'amber' },
  { id: 'o-5', title: 'Revenue Operations Tiger Team', type: 'Project', department: 'Go-to-Market', departmentCode: 'GTM', description: 'Untangle the handoff between sales and customer success with a 90-day tiger team.', weeklyHours: 10, matchScore: 78, candidates: 7, requiredSkills: ['Revenue Ops', 'Process Design'], missingSkills: ['Process Design', 'Forecasting'], fit: { skills: 72, capacity: 83, growth: 84 }, status: 'Open', posted: '2 weeks ago', tone: 'rose' },
  { id: 'o-6', title: 'FinOps Automation Project', type: 'Project', department: 'Finance', departmentCode: 'FIN', description: 'Automate cloud cost allocation and monthly variance narratives.', weeklyHours: 6, matchScore: 72, candidates: 3, requiredSkills: ['FinOps', 'SQL'], missingSkills: ['Cloud Cost Tooling'], fit: { skills: 68, capacity: 88, growth: 74 }, status: 'Open', posted: '2 weeks ago', tone: 'teal' },
];

export const OPPORTUNITY_TYPES: OpportunityTypeSlice[] = [
  { name: 'Projects', value: 5, color: '#6366f1' },
  { name: 'Roles', value: 5, color: '#8b5cf6' },
  { name: 'Mentorships', value: 4, color: '#14b8a6' },
];

export const OPPORTUNITY_STATS = {
  total: 14,
  open: 9,
  filled: 3,
  closed: 2,
  matches: 24,
  avgScore: 84,
};

export const RECOGNITIONS: Recognition[] = [
  { id: 'r-1', recipient: 'Kabir Shah', recipientCode: 'KS-1003', department: 'Engineering', category: 'technical_craft', title: 'Resilient auth migration', message: 'Delivered a zero-downtime auth cutover with a clear rollback path and meticulous documentation.', nominator: 'Maya Iyer', time: hoursAgo(2), reactions: 24, tone: 'indigo' },
  { id: 'r-2', recipient: 'Zoya Khan', recipientCode: 'KS-1004', department: 'Data & AI', category: 'innovation', title: 'Vector search p95 halved', message: 'Reworked the retrieval pipeline and cut p95 latency in half without losing recall.', nominator: 'Rohan Das', time: hoursAgo(6), reactions: 18, tone: 'violet' },
  { id: 'r-3', recipient: 'Nisha Rao', recipientCode: 'KS-1005', department: 'Engineering', category: 'collaboration', title: 'Cross-team release bridge', message: 'Kept three teams aligned through a difficult release week and surfaced risks before they became incidents.', nominator: 'Maya Iyer', time: hoursAgo(26), reactions: 31, tone: 'teal' },
  { id: 'r-4', recipient: 'Leela Nair', recipientCode: 'KS-1006', department: 'Product & Design', category: 'mentorship', title: 'Accessibility office hours', message: 'Created a weekly space where engineers and designers can learn accessibility in practice.', nominator: 'Anika Sen', time: hoursAgo(51), reactions: 12, tone: 'amber' },
  { id: 'r-5', recipient: 'Aditya Kulkarni', recipientCode: 'KS-1016', department: 'Finance', category: 'delivery_impact', title: 'Closed Q3 with zero variance', message: 'Built a rigorous forecast review rhythm that made the quarter unusually predictable.', nominator: 'Aarav Mehta', time: hoursAgo(74), reactions: 27, tone: 'violet' },
  { id: 'r-6', recipient: 'Maya Iyer', recipientCode: 'KS-1002', department: 'Engineering', category: 'mentorship', title: 'Grew three new managers', message: 'Coached three first-time managers through their first performance cycles with care.', nominator: 'Aarav Mehta', time: hoursAgo(99), reactions: 35, tone: 'rose' },
];

export const RECOGNITION_CATEGORIES = {
  delivery_impact: 46,
  technical_craft: 31,
  collaboration: 24,
  mentorship: 16,
  innovation: 11,
};

export const RECOGNITION_MONTHS: RecognitionMonth[] = [
  { month: 'Jun', count: 14 },
  { month: 'Jul', count: 17 },
  { month: 'Aug', count: 19 },
  { month: 'Sep', count: 22 },
  { month: 'Oct', count: 25 },
  { month: 'Nov', count: 31 },
];

export const TOP_RECOGNIZED: TopRecognized[] = [
  { name: 'Maya Iyer', department: 'Engineering', count: 11, tone: 'rose' },
  { name: 'Kabir Shah', department: 'Engineering', count: 9, tone: 'indigo' },
  { name: 'Zoya Khan', department: 'Data & AI', count: 8, tone: 'amber' },
  { name: 'Leela Nair', department: 'Product & Design', count: 7, tone: 'violet' },
];

export const AUDIT_EVENTS: AuditEvent[] = [
  { id: 'a-1', time: hoursAgo(1), actor: 'Aarav Mehta', actorRole: 'admin', action: 'update', entityType: 'employee', entityLabel: 'KS-1003 · Kabir Shah', summary: 'Updated weekly capacity from 36 to 40 hours.', severity: 'notice' },
  { id: 'a-2', time: hoursAgo(3), actor: 'Maya Iyer', actorRole: 'manager', action: 'create', entityType: 'goal', entityLabel: 'Lead PostgreSQL performance program', summary: 'Created a development goal linked to PostgreSQL performance.', severity: 'info' },
  { id: 'a-3', time: hoursAgo(5), actor: 'Rohan Das', actorRole: 'manager', action: 'moderate', entityType: 'recognition', entityLabel: 'KS-1004 · Vector search p95 halved', summary: 'Approved a recognition after moderation review.', severity: 'notice' },
  { id: 'a-4', time: hoursAgo(9), actor: 'Aarav Mehta', actorRole: 'admin', action: 'archive', entityType: 'employee', entityLabel: 'KS-0971 · Former contractor', summary: 'Archived an employee record; historical analytics retained.', severity: 'sensitive' },
  { id: 'a-5', time: hoursAgo(18), actor: 'Tara Joshi', actorRole: 'manager', action: 'create', entityType: 'opportunity', entityLabel: 'Revenue Operations Tiger Team', summary: 'Opened a cross-functional project opportunity.', severity: 'info' },
  { id: 'a-6', time: hoursAgo(22), actor: 'Meera Pillai', actorRole: 'manager', action: 'update', entityType: 'workload_followup', entityLabel: 'KS-1002 · Recovery plan', summary: 'Moved a workload follow-up to in progress.', severity: 'notice' },
  { id: 'a-7', time: hoursAgo(29), actor: 'Aarav Mehta', actorRole: 'admin', action: 'login', entityType: 'auth', entityLabel: 'aarav.mehta@karyasetu.com', summary: 'Successful administrator sign-in from Bengaluru.', severity: 'info' },
  { id: 'a-8', time: hoursAgo(32), actor: 'Anika Sen', actorRole: 'employee', action: 'create', entityType: 'recognition', entityLabel: 'KS-1006 · Leela Nair', summary: 'Nominated a teammate for mentorship recognition.', severity: 'info' },
  { id: 'a-9', time: hoursAgo(41), actor: 'Aarav Mehta', actorRole: 'admin', action: 'update', entityType: 'department_skill_target', entityLabel: 'ENG · PostgreSQL performance', summary: 'Raised the target coverage from 70% to 75%.', severity: 'notice' },
  { id: 'a-10', time: hoursAgo(48), actor: 'Maya Iyer', actorRole: 'manager', action: 'archive', entityType: 'workload_task', entityLabel: 'Legacy migration checklist', summary: 'Archived a completed workload task.', severity: 'info' },
];

export const NOTIFICATIONS: NotificationItem[] = [
  { id: 'n-1', title: 'Skills coverage crossed 78%', detail: 'Engineering and Data & AI led the quarter-over-quarter lift.', time: '12m ago', unread: true, tone: 'teal', category: 'growth' },
  { id: 'n-2', title: '3 goals are due this week', detail: 'Two engineering goals and one design goal need a checkpoint.', time: '1h ago', unread: true, tone: 'amber', category: 'growth' },
  { id: 'n-3', title: 'New recognition awaiting review', detail: 'A recognition for Nisha Rao is ready for moderation.', time: '3h ago', unread: true, tone: 'violet', category: 'recognition' },
  { id: 'n-4', title: 'Workload threshold crossed', detail: 'Two engineering profiles moved above 100% assigned capacity.', time: '5h ago', unread: false, tone: 'rose', category: 'workload' },
  { id: 'n-5', title: 'Quarterly workforce review', detail: 'The Q4 review pack is ready for department calibration.', time: 'Yesterday', unread: false, tone: 'indigo', category: 'workforce' },
];

export const ACTIVITY: ActivityItem[] = [
  { id: 'act-1', actor: 'Aarav Mehta', action: 'updated capacity for', target: 'Kabir Shah', time: '1h ago', tone: 'indigo' },
  { id: 'act-2', actor: 'Maya Iyer', action: 'created a growth goal', target: 'PostgreSQL performance', time: '3h ago', tone: 'teal' },
  { id: 'act-3', actor: 'Rohan Das', action: 'approved recognition', target: 'Vector search p95 halved', time: '5h ago', tone: 'violet' },
  { id: 'act-4', actor: 'Tara Joshi', action: 'opened opportunity', target: 'Revenue Operations Tiger Team', time: '18h ago', tone: 'amber' },
  { id: 'act-5', actor: 'Aarav Mehta', action: 'archived employee record', target: 'Former contractor', time: '9h ago', tone: 'rose' },
];

export const OVERVIEW: OverviewSnapshot = {
  kpis: KPIS,
  headcount: HEADCOUNT,
  departments: DEPARTMENTS,
  skillCategories: SKILL_CATEGORIES,
  skillRadar: SKILL_RADAR,
  workloadSplit: WORKLOAD_SPLIT,
  recognition: RECOGNITIONS,
  opportunities: OPPORTUNITIES,
  activity: ACTIVITY,
};
