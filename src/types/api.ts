/** Response types for the KARYASETU HTTP API (mirrors src/server/services). */

export interface Pagination {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface Paginated<T> {
  items: T[];
  pagination: Pagination;
}

export interface DepartmentSummary {
  id: number;
  name: string;
  code: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  totalEmployees: number;
  activeEmployees: number;
}

export type EmploymentStatus = 'active' | 'on_leave';

export interface EmployeeListItem {
  id: number;
  employeeCode: string;
  fullName: string;
  email: string;
  phone: string;
  location: string;
  departmentId: number;
  departmentName: string;
  departmentCode: string;
  designation: string;
  joiningDate: string;
  employmentStatus: EmploymentStatus;
  weeklyCapacityHours: number;
  avatarUrl: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeDetail extends EmployeeListItem {
  bio: string;
}

export interface EmployeeSkill {
  id: number;
  skillId: number;
  skillName: string;
  category: string;
  proficiencyLevel: number;
  yearsExperience: string;
  updatedAt: string;
}

export interface EmployeeSkillTarget {
  skillId: number;
  skillName: string;
  category: string;
  targetProficiency: number;
  targetCoveragePct: number;
  currentProficiency: number;
  gap: number;
}

export interface EmployeeProfileResponse {
  overview: EmployeeDetail;
  skillsAndGaps: {
    skills: EmployeeSkill[];
    departmentTargets: EmployeeSkillTarget[];
  };
  growthAndMilestones: { goals: Array<Goal & { milestones: Milestone[] }> };
  workloadAndPulse: WorkloadProfile;
  achievementsAndAudit: {
    recognitions: Recognition[];
    auditHistory: AuditLogEntry[];
  };
}

export type GoalStatus = 'not_started' | 'in_progress' | 'completed' | 'paused';

export interface Milestone {
  id: number;
  goalId: number;
  title: string;
  notes: string;
  isCompleted: boolean;
  completedAt: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface Goal {
  id: number;
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  departmentId: number;
  targetSkillId: number | null;
  targetSkillName: string | null;
  sourceOpportunityId: number | null;
  sourceOpportunityTitle: string | null;
  title: string;
  description: string;
  status: GoalStatus;
  progressPct: number;
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
  milestones: Milestone[];
}

export interface GoalDetail {
  goal: Goal;
  employee?: { id: number; employeeCode: string; fullName: string };
  department?: { id: number; name: string; code: string } | null;
  targetSkill?: { id: number; name: string; category: string } | null;
  milestones: Milestone[];
  progress?: { totalMilestones: number; completedMilestones: number; progressPct: number };
}

export interface WorkloadTask {
  id: number;
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  departmentId: number;
  departmentCode: string;
  departmentName: string;
  title: string;
  projectArea: string;
  estimatedHours: number;
  priority: 'low' | 'medium' | 'high' | 'critical';
  status: 'assigned' | 'in_progress' | 'completed';
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
  isOverdue: boolean;
}

export interface WorkloadCheckin {
  id: number;
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  departmentId: number;
  departmentCode: string;
  weekStartDate: string;
  regularHours: number;
  overtimeHours: number;
  energyLevel: number | null;
  note: string | null;
  privacyLevel: 'aggregate_only' | 'manager_visible';
  createdAt: string;
  updatedAt: string;
  privacyRedacted: boolean;
}

export interface WorkloadFollowup {
  id: number;
  employeeId: number;
  employeeCode: string;
  employeeName: string;
  departmentId: number;
  departmentCode: string;
  managerUserId: number | null;
  actionType: 'task_rebalance' | 'scope_adjustment' | 'checkin_meeting' | 'recovery_time';
  notes?: string;
  status: 'planned' | 'in_progress' | 'completed';
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface WorkloadProfile {
  weeklyCapacityHours: number;
  activeAssignedHours: number;
  tasks: WorkloadTask[];
  checkins: WorkloadCheckin[];
  followups: WorkloadFollowup[];
}

export type OpportunityType = 'role' | 'project' | 'mentorship';
export type OpportunityStatus = 'open' | 'filled' | 'closed';

export interface OpportunitySkill {
  id: number;
  skillId: number;
  skillName: string;
  category: string;
  minProficiency: number;
  requirementType: 'required' | 'preferred';
}

export interface Opportunity {
  id: number;
  title: string;
  opportunityType: OpportunityType;
  departmentId: number;
  departmentCode: string;
  departmentName: string;
  description: string;
  weeklyHoursRequired: number;
  startDate: string | null;
  status: OpportunityStatus;
  createdByUserId: number | null;
  createdAt: string;
  updatedAt: string;
  skills: OpportunitySkill[];
}

export interface MatchSkill {
  skillId: number;
  skillName: string;
  category: string;
  requirementType: 'required' | 'preferred';
  minProficiency: number;
  employeeProficiency: number;
}

export interface OpportunityMatch {
  employee: {
    id: number;
    employeeCode: string;
    fullName: string;
    departmentId: number;
    departmentCode: string;
    departmentName: string;
    designation: string;
    employmentStatus: EmploymentStatus;
  };
  opportunity: {
    id: number;
    title: string;
    opportunityType: OpportunityType;
    departmentId: number;
    departmentCode: string;
    departmentName: string;
    weeklyHoursRequired: number;
    startDate: string | null;
    status: OpportunityStatus;
  };
  matchScore: number;
  dimensionBreakdown: {
    skills: { available: boolean; targetWeightPct: number; effectiveWeightPct: number; score: number | null };
    interests: { available: boolean; targetWeightPct: number; effectiveWeightPct: number; score: number | null; reason?: string };
    workloadSuitability: { available: boolean; targetWeightPct: number; effectiveWeightPct: number; score: number | null };
  };
  matchedSkills: MatchSkill[];
  missingSkills: MatchSkill[];
  belowRequiredSkills: MatchSkill[];
  employeeSkillGaps: Array<{ skillId: number; skillName: string; currentProficiency: number; targetProficiency: number; gap: number }>;
  workloadSuitability: {
    status: 'suitable' | 'stretched' | 'overloaded' | string;
    score: number;
    weeklyCapacityHours: number;
    activeAssignedHours: number;
    availableCapacityHours: number;
    opportunityWeeklyHoursRequired: number;
    currentUtilizationPct: number;
    projectedUtilizationPct: number;
  };
  explanation: string;
  recommendations: string[];
}

export interface OpportunityMatchResponse extends Paginated<OpportunityMatch> {
  scope: string;
  scoringFormula: Record<string, unknown>;
}

export interface Skill {
  id: number;
  name: string;
  category: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  activeEmployeeCount: number;
  averageProficiency: number;
}

export interface DepartmentSkillTarget {
  skillId: number;
  skillName: string;
  category: string;
  targetProficiency: number;
  targetCoveragePct: number;
  currentProficiency?: number;
  gap?: number;
  activeEmployeeCount?: number;
  employeesMeetingTarget?: number;
}

export interface DepartmentSkillsAnalysis {
  department: { id: number; name: string; code: string; activeWorkforceCount: number };
  targets: DepartmentSkillTarget[];
  coverage?: Record<string, unknown>;
  summary?: Record<string, unknown>;
}

export interface SkillGapRow {
  departmentId: number;
  departmentCode: string;
  departmentName: string;
  skillId: number;
  skillName: string;
  category: string;
  departmentWorkforceCount: number;
  employeesWithSkillCount: number;
  employeesMeetingTargetCount: number;
  targetProficiency: number;
  averageProficiency: number;
  proficiencyGap: number;
  targetCoveragePct: number;
  coveragePct: number;
  targetMetCoveragePct: number;
  coverageGapPct: number;
  gapSeverityScore: number;
  requiresDevelopment: boolean;
}

export interface SkillsAnalytics {
  scope: string;
  summary: {
    totalCatalogSkills: number;
    activeWorkforceCount: number;
    totalSkillAssignments: number;
    departmentsAnalyzed: number;
    skillsRequiringDevelopmentCount: number;
  };
  skillDistribution: Array<{
    skillId: number;
    skillName: string;
    category: string;
    employeeCount: number;
    workforceCoveragePct: number;
    averageProficiency: number;
    employees: Array<{ employeeId: number; employeeCode: string; fullName: string; departmentCode: string; proficiencyLevel: number }>;
  }>;
  departmentCoverage: Array<{
    departmentId: number;
    departmentCode: string;
    departmentName: string;
    activeWorkforceCount: number;
    targetsCount: number;
    targetsMetCount: number;
    avgCoveragePct: number;
    avgTargetMetCoveragePct: number;
  }>;
  largestSkillGaps: SkillGapRow[];
  skillsRequiringDevelopment: Array<{
    skillId: number;
    skillName: string;
    category: string;
    departmentsWithGapCount: number;
    maxProficiencyGap: number;
    maxCoverageGapPct: number;
  }>;
}

export interface WorkloadAnalytics {
  scope: string;
  summary: {
    activeWorkforceCount: number;
    totalWeeklyCapacityHours: number;
    utilizationPct: number;
    totalTasks: number;
    activeTaskCount: number;
    completedTaskCount: number;
    overdueTaskCount: number;
    activeAssignedHours: number;
    totalEstimatedHours: number;
    tasksByStatus: Record<string, number>;
    tasksByPriority: Record<string, number>;
    overallocatedCount: number;
    balancedCount: number;
    underutilizedCount: number;
  };
  checkInOverview: {
    suppressed: boolean;
    minimumContributorsRequired: number;
    contributorCount: number;
    checkinCount: number;
    suppressionReason: string | null;
    averageEnergyLevel: number | null;
    averageRegularHours: number | null;
    averageOvertimeHours: number | null;
    totalOvertimeHours: number | null;
    weeklyTrends: Array<{
      weekStartDate: string;
      suppressed: boolean;
      contributorCount: number;
      checkinCount: number;
      averageEnergyLevel: number | null;
      averageRegularHours: number | null;
      averageOvertimeHours: number | null;
    }>;
  };
  departmentWorkloads: Array<{
    departmentId: number;
    departmentCode: string;
    departmentName: string;
    activeWorkforceCount: number;
    totalWeeklyCapacityHours: number;
    activeAssignedHours: number;
    utilizationPct: number;
    totalTasks?: number;
    activeTaskCount?: number;
    overdueTaskCount: number;
    tasksByStatus?: Record<string, number>;
    tasksByPriority?: Record<string, number>;
    checkInAggregates?: WorkloadAnalytics['checkInOverview'] | null;
  }>;
  workloadDistribution: Array<{
    employeeId: number;
    employeeCode: string;
    fullName: string;
    departmentId: number;
    departmentCode: string;
    weeklyCapacityHours: number;
    activeTaskCount: number;
    overdueTaskCount: number;
    activeAssignedHours: number;
    utilizationPct: number;
    loadBand: 'overallocated' | 'balanced' | 'underutilized';
  }>;
}

export type RecognitionCategory =
  | 'delivery_impact'
  | 'technical_craft'
  | 'collaboration'
  | 'mentorship'
  | 'innovation';

export type ModerationStatus = 'approved' | 'flagged' | 'hidden';

export interface Recognition {
  id: number;
  recipientEmployeeId: number;
  recipientEmployeeCode: string;
  recipientName: string;
  departmentId: number;
  departmentCode: string;
  departmentName: string;
  nominatorUserId: number | null;
  nominatorName: string | null;
  category: RecognitionCategory;
  title: string;
  message: string;
  relatedGoalId: number | null;
  relatedGoalTitle: string | null;
  relatedTaskId: number | null;
  relatedTaskTitle: string | null;
  moderationStatus: ModerationStatus;
  createdAt: string;
  updatedAt: string;
  moderatedByUserId: number | null;
  moderatedByName: string | null;
  moderationReason: string | null;
  moderatedAt: string | null;
}

export interface AuditLogEntry {
  id: number;
  actorUserId: number | null;
  actorEmail: string;
  actorRole: 'admin' | 'manager' | 'employee';
  actorName: string | null;
  entityType: string;
  entityId: number;
  entityLabel: string;
  action: string;
  changes: Record<string, unknown> | null;
  createdAt: string;
}

export interface RecentActivityItem {
  id: number;
  actorUserId: number | null;
  actorEmail: string;
  actorRole: 'admin' | 'manager' | 'employee';
  actorName: string | null;
  entityType: string;
  entityId: number;
  entityLabel: string;
  action: string;
  createdAt: string;
}

export interface OverviewAnalytics {
  meta: {
    scope: string;
    scopedDepartmentId: number | null;
    timezone: string;
    asOfDate: string;
    filters: Record<string, unknown>;
    archivedEmployeesExcluded: boolean;
  };
  workforce: {
    totalActiveEmployees: number;
    totalOnLeaveEmployees: number;
    totalWorkforceCount: number;
    archivedExcludedCount: number;
    byEmploymentStatus: Record<string, number>;
    byDepartment: Array<{
      departmentId: number;
      departmentCode: string;
      departmentName: string;
      activeCount: number;
      onLeaveCount: number;
      totalWorkforceCount: number;
    }>;
    recentAdditions: { windowStart: string; windowEnd: string; totalCount: number; items: EmployeeListItem[] };
  };
  skillsIntelligence: {
    totalCatalogSkills: number;
    totalSkillAssignments: number;
    skillsRequiringDevelopmentCount: number;
    overallAverageCoveragePct: number;
    overallTargetMetCoveragePct: number;
    departmentCoverage: SkillsAnalytics['departmentCoverage'];
    topSkills: Array<{ skillId: number; skillName: string; category: string; employeeCount: number; workforceCoveragePct: number; averageProficiency: number }>;
    highestPrioritySkillGaps: SkillGapRow[];
  };
  growthPlans: {
    totalGoals: number;
    activeGoals: number;
    completedGoals: number;
    byStatus: Record<GoalStatus, number>;
    goalCompletionRatePct: number;
    averageGoalProgressPct: number;
    overdueActiveGoalsCount: number;
    milestones: { totalMilestones: number; completedMilestones: number; pendingMilestones: number; completionRatePct: number };
  };
  workloadPulse: {
    activeWorkforceCount: number;
    totalWeeklyCapacityHours: number;
    totalActiveAssignedHours: number;
    overallUtilizationPct: number;
    distributionSummary: { overallocatedCount: number; balancedCount: number; underutilizedCount: number };
    taskSummary: { totalTasks: number; activeTaskCount: number; completedTaskCount: number; overdueTaskCount: number; tasksByStatus: Record<string, number>; tasksByPriority: Record<string, number> };
    departmentWorkloads: WorkloadAnalytics['departmentWorkloads'];
    checkInAggregates: WorkloadAnalytics['checkInOverview'];
  };
  opportunityIntelligence: {
    totalOpportunities: number;
    openOpportunities: number;
    byStatus: Record<string, number>;
    openByType: Record<string, number>;
    byType: Record<string, number>;
    byDepartment: Array<{ departmentId: number; departmentCode: string; departmentName: string; openCount: number; totalCount: number }>;
    matchingInsights: {
      totalEligibleOpenMatches: number;
      topMatches: Array<{
        opportunityId: number;
        opportunityTitle: string;
        opportunityType: OpportunityType;
        departmentCode: string;
        employeeId: number;
        employeeCode: string;
        employeeName: string;
        matchScore: number;
        suitabilityStatus: string;
        explanation: string;
      }>;
    };
  };
  recognition: {
    approvedCount: number;
    byCategory: Record<RecognitionCategory, number>;
    recentApproved: Array<{
      id: number;
      recipientEmployeeId: number;
      recipientEmployeeCode: string;
      recipientName: string;
      departmentId: number;
      departmentCode: string;
      category: RecognitionCategory;
      title: string;
      createdAt: string;
    }>;
    monthlyTrends: Array<{ month: string; count: number }>;
  };
  recentActivity: {
    accessible: boolean;
    scope: string;
    items: RecentActivityItem[];
  };
}

export type ApiRole = 'admin' | 'manager' | 'employee';

export interface DepartmentInput {
  name: string;
  code: string;
  description?: string;
}

export interface EmployeeInput {
  employeeCode?: string;
  fullName: string;
  email: string;
  phone?: string;
  location?: string;
  departmentId: number;
  designation: string;
  joiningDate: string;
  employmentStatus?: EmploymentStatus;
  weeklyCapacityHours?: number;
  bio?: string;
}

export interface SkillInput {
  name: string;
  category: string;
  description?: string;
}

export interface GoalInput {
  employeeId: number;
  targetSkillId?: number | null;
  sourceOpportunityId?: number | null;
  title: string;
  description?: string;
  dueDate?: string | null;
  milestones?: Array<{ title: string; notes?: string; isCompleted?: boolean; sortOrder?: number }>;
}

export interface TaskInput {
  employeeId: number;
  title: string;
  projectArea?: string;
  estimatedHours: number;
  priority?: WorkloadTask['priority'];
  status?: WorkloadTask['status'];
  dueDate?: string | null;
}

export interface CheckinInput {
  employeeId?: number;
  weekStartDate: string;
  regularHours: number;
  overtimeHours?: number;
  energyLevel: number;
  note?: string | null;
  privacyLevel?: WorkloadCheckin['privacyLevel'];
}

export interface OpportunityInput {
  title: string;
  opportunityType: OpportunityType;
  departmentId: number;
  description: string;
  weeklyHoursRequired: number;
  startDate?: string | null;
  status?: OpportunityStatus;
  skills?: Array<{ skillId: number; minProficiency: number; requirementType?: 'required' | 'preferred' }>;
}

export interface RecognitionInput {
  recipientEmployeeId: number;
  category: RecognitionCategory;
  title: string;
  message: string;
}
