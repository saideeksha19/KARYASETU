import type { Role, SessionUser } from '../types';
import type {
  AuditLogEntry,
  CheckinInput,
  DepartmentInput,
  DepartmentSkillTarget,
  DepartmentSkillsAnalysis,
  DepartmentSummary,
  EmployeeDetail,
  EmployeeInput,
  EmployeeListItem,
  EmployeeProfileResponse,
  EmployeeSkill,
  EmployeeSkillTarget,
  Goal,
  GoalInput,
  Milestone,
  Opportunity,
  OpportunityInput,
  OpportunityMatchResponse,
  OverviewAnalytics,
  Paginated,
  Pagination,
  Recognition,
  RecognitionInput,
  Skill,
  SkillsAnalytics,
  SkillInput,
  TaskInput,
  WorkloadAnalytics,
  WorkloadCheckin,
  WorkloadFollowup,
  WorkloadTask,
} from '../types/api';

/**
 * The backend returns validation details as a field -> messages map
 * (`VALIDATION_ERROR`), and rate limiting returns `{ retryAfterSeconds }`.
 */
export type ApiErrorDetails =
  | Record<string, string[]>
  | { retryAfterSeconds?: number }
  | Array<{ path?: string; message?: string }>;

export interface ApiErrorPayload {
  code?: string;
  message?: string;
  details?: ApiErrorDetails;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: ApiErrorPayload['details'];

  constructor(status: number, payload: ApiErrorPayload) {
    super(payload.message ?? 'The request could not be completed.');
    this.name = 'ApiError';
    this.status = status;
    this.code = payload.code ?? 'REQUEST_FAILED';
    this.details = payload.details;
  }
}

interface ApiErrorEnvelope {
  error?: ApiErrorPayload;
}

interface AuthResponse {
  authenticated: boolean;
  user: SessionUser;
}

type QueryValue = string | number | boolean | undefined | null;

function buildQuery(params?: Record<string, QueryValue>): string {
  if (!params) return '';
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : '';
}

async function request<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  // The backend's CSRF guard accepts this header for cookie-authenticated
  // mutations when Origin/Referer are absent.
  if (method !== 'GET' && method !== 'HEAD') {
    headers.set('X-Requested-With', 'XMLHttpRequest');
  }

  // Bound every request so a stalled API can never leave a form spinning forever.
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25_000);

  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      method,
      headers,
      credentials: 'include',
      signal: init.signal ?? controller.signal,
    });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new ApiError(0, {
        code: 'REQUEST_TIMEOUT',
        message: 'The workspace service took too long to respond. Please try again.',
      });
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const envelope = (payload ?? {}) as ApiErrorEnvelope;
    throw new ApiError(response.status, envelope.error ?? {
      message: `Request failed with status ${response.status}.`,
    });
  }

  return payload as T;
}

function resource<T>(path: string, id: number): string {
  return `${path}/${id}`;
}

/** Typed endpoint map for the KARYASETU backend. */
export const api = {
  session: () => request<AuthResponse>('/api/auth/me'),
  authStatus: () => request<{ bootstrapRequired: boolean; adminInitialized: boolean; demoMode: boolean }>('/api/auth/status'),
  login: (email: string, password: string) =>
    request<AuthResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  logout: () =>
    request<{ authenticated: boolean }>('/api/auth/logout', { method: 'POST' }),

  // Analytics ---------------------------------------------------------------
  overview: (params?: { departmentId?: number; fromDate?: string; toDate?: string; weekStartDate?: string }) =>
    request<OverviewAnalytics>(`/api/analytics/overview${buildQuery(params)}`),
  skillsAnalytics: () => request<SkillsAnalytics>('/api/analytics/skills'),
  workloadAnalytics: (params?: { weekStartDate?: string }) =>
    request<WorkloadAnalytics>(`/api/analytics/workload${buildQuery(params)}`),

  // Departments -------------------------------------------------------------
  departments: () => request<{ items: DepartmentSummary[] }>('/api/departments'),
  department: (id: number) =>
    request<{ department: DepartmentSummary }>(resource('/api/departments', id)),
  createDepartment: (input: DepartmentInput) =>
    request<{ department: DepartmentSummary }>('/api/departments', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updateDepartment: (id: number, input: Partial<DepartmentInput>) =>
    request<{ department: DepartmentSummary }>(resource('/api/departments', id), {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),

  // Employees ---------------------------------------------------------------
  employees: (params?: {
    search?: string;
    departmentId?: number;
    status?: 'active' | 'on_leave' | 'archived' | 'all';
    includeArchived?: boolean;
    designation?: string;
    sortBy?: 'employeeCode' | 'fullName' | 'joiningDate' | 'department' | 'designation' | 'status' | 'createdAt';
    sortOrder?: 'asc' | 'desc';
    page?: number;
    pageSize?: number;
  }) =>
    request<Paginated<EmployeeListItem>>(`/api/employees${buildQuery(params)}`),
  employee: (id: number) =>
    request<{ employee: EmployeeDetail }>(resource('/api/employees', id)),
  employeeProfile: (id: number) =>
    request<{ profile: EmployeeProfileResponse }>(`${resource('/api/employees', id)}/profile`),
  createEmployee: (input: EmployeeInput) =>
    request<{ employee: EmployeeDetail }>('/api/employees', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updateEmployee: (id: number, input: Partial<EmployeeInput>) =>
    request<{ employee: EmployeeDetail }>(resource('/api/employees', id), {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  archiveEmployee: (id: number, reason: string) =>
    request<{ employee: EmployeeDetail }>(`${resource('/api/employees', id)}/archive`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),
  restoreEmployee: (id: number) =>
    request<{ employee: EmployeeDetail }>(`${resource('/api/employees', id)}/restore`, {
      method: 'POST',
    }),
  deleteEmployee: (id: number, confirmEmployeeCode: string) =>
    request<{ deleted: boolean; employeeCode?: string }>(resource('/api/employees', id), {
      method: 'DELETE',
      body: JSON.stringify({ confirmEmployeeCode }),
    }),

  // Skills ------------------------------------------------------------------
  skills: (params?: {
    search?: string;
    category?: string;
    sortBy?: 'name' | 'category' | 'createdAt';
    sortOrder?: 'asc' | 'desc';
    page?: number;
    pageSize?: number;
  }) => request<Paginated<Skill>>(`/api/skills${buildQuery(params)}`),
  createSkill: (input: SkillInput) =>
    request<{ skill: Skill }>('/api/skills', { method: 'POST', body: JSON.stringify(input) }),
  updateSkill: (id: number, input: Partial<SkillInput>) =>
    request<{ skill: Skill }>(resource('/api/skills', id), {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  employeeSkills: (employeeId: number) =>
    request<{ items: EmployeeSkill[] }>(`${resource('/api/employees', employeeId)}/skills`),
  employeeSkillGaps: (employeeId: number) =>
    request<{ items?: EmployeeSkillTarget[]; skills?: EmployeeSkillTarget[]; departmentTargets?: EmployeeSkillTarget[] }>(
      `${resource('/api/employees', employeeId)}/skills/gaps`
    ),
  assignEmployeeSkill: (
    employeeId: number,
    input: { skillId: number; proficiencyLevel: number; yearsExperience?: number }
  ) =>
    request<{ employeeSkill: EmployeeSkill }>(`${resource('/api/employees', employeeId)}/skills`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updateEmployeeSkill: (
    employeeId: number,
    skillId: number,
    input: { proficiencyLevel?: number; yearsExperience?: number }
  ) =>
    request<{ employeeSkill: EmployeeSkill }>(
      `${resource('/api/employees', employeeId)}/skills/${skillId}`,
      { method: 'PATCH', body: JSON.stringify(input) }
    ),
  removeEmployeeSkill: (employeeId: number, skillId: number) =>
    request<{ removed: boolean }>(`${resource('/api/employees', employeeId)}/skills/${skillId}`, {
      method: 'DELETE',
    }),
  departmentSkillTargets: (departmentId: number) =>
    request<{ items: DepartmentSkillTarget[] }>(
      `${resource('/api/departments', departmentId)}/skill-targets`
    ),
  createDepartmentSkillTarget: (
    departmentId: number,
    input: { skillId: number; targetProficiency: number; targetCoveragePct: number }
  ) =>
    request<{ target: DepartmentSkillTarget }>(
      `${resource('/api/departments', departmentId)}/skill-targets`,
      { method: 'POST', body: JSON.stringify(input) }
    ),
  updateDepartmentSkillTarget: (
    departmentId: number,
    skillId: number,
    input: { targetProficiency?: number; targetCoveragePct?: number }
  ) =>
    request<{ target: DepartmentSkillTarget }>(
      `${resource('/api/departments', departmentId)}/skill-targets/${skillId}`,
      { method: 'PATCH', body: JSON.stringify(input) }
    ),
  departmentSkillsAnalysis: (departmentId: number) =>
    request<DepartmentSkillsAnalysis>(`${resource('/api/departments', departmentId)}/skills/analysis`),

  // Growth ------------------------------------------------------------------
  goals: (params?: {
    employeeId?: number;
    status?: string;
    targetSkillId?: number;
    sourceOpportunityId?: number;
    page?: number;
    pageSize?: number;
  }) => request<Paginated<Goal>>(`/api/goals${buildQuery(params)}`),
  goal: (id: number) => request<{ goal: Goal }>(resource('/api/goals', id)),
  createGoal: (input: GoalInput) =>
    request<{ goal: Goal }>('/api/goals', { method: 'POST', body: JSON.stringify(input) }),
  updateGoal: (
    id: number,
    input: {
      title?: string;
      description?: string;
      targetSkillId?: number | null;
      sourceOpportunityId?: number | null;
      status?: string;
      dueDate?: string | null;
    }
  ) =>
    request<{ goal: Goal }>(resource('/api/goals', id), {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  milestones: (goalId: number) =>
    request<{ items: Milestone[] }>(`${resource('/api/goals', goalId)}/milestones`),
  createMilestone: (
    goalId: number,
    input: { title: string; notes?: string; isCompleted?: boolean; sortOrder?: number }
  ) =>
    request<{ milestone: Milestone } | { goal: Goal }>(
      `${resource('/api/goals', goalId)}/milestones`,
      { method: 'POST', body: JSON.stringify(input) }
    ),
  updateMilestone: (
    goalId: number,
    milestoneId: number,
    input: { title?: string; notes?: string; isCompleted?: boolean; sortOrder?: number }
  ) =>
    request<{ milestone: Milestone } | { goal: Goal }>(
      `${resource('/api/goals', goalId)}/milestones/${milestoneId}`,
      { method: 'PATCH', body: JSON.stringify(input) }
    ),
  deleteMilestone: (goalId: number, milestoneId: number) =>
    request<{ deleted: boolean }>(`${resource('/api/goals', goalId)}/milestones/${milestoneId}`, {
      method: 'DELETE',
    }),

  // Workload ----------------------------------------------------------------
  tasks: (params?: {
    search?: string;
    employeeId?: number;
    departmentId?: number;
    status?: string;
    priority?: string;
    overdueOnly?: boolean;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
    page?: number;
    pageSize?: number;
  }) => request<Paginated<WorkloadTask>>(`/api/tasks${buildQuery(params)}`),
  createTask: (input: TaskInput) =>
    request<{ task: WorkloadTask }>('/api/tasks', { method: 'POST', body: JSON.stringify(input) }),
  updateTask: (id: number, input: Partial<TaskInput>) =>
    request<{ task: WorkloadTask }>(resource('/api/tasks', id), {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  deleteTask: (id: number) =>
    request<{ deleted: boolean }>(resource('/api/tasks', id), { method: 'DELETE' }),
  checkins: (params?: {
    employeeId?: number;
    departmentId?: number;
    weekStartDate?: string;
    privacyLevel?: string;
    page?: number;
    pageSize?: number;
  }) => request<Paginated<WorkloadCheckin>>(`/api/workload/checkins${buildQuery(params)}`),
  createCheckin: (input: CheckinInput) =>
    request<{ checkin: WorkloadCheckin }>('/api/workload/checkins', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updateCheckin: (id: number, input: Partial<CheckinInput>) =>
    request<{ checkin: WorkloadCheckin }>(resource('/api/workload/checkins', id), {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  followups: (params?: {
    employeeId?: number;
    departmentId?: number;
    status?: string;
    actionType?: string;
    page?: number;
    pageSize?: number;
  }) => request<Paginated<WorkloadFollowup>>(`/api/workload/followups${buildQuery(params)}`),
  createFollowup: (input: {
    employeeId: number;
    actionType: WorkloadFollowup['actionType'];
    notes: string;
    status?: WorkloadFollowup['status'];
  }) =>
    request<{ followup: WorkloadFollowup }>('/api/workload/followups', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updateFollowup: (
    id: number,
    input: { actionType?: string; notes?: string; status?: string }
  ) =>
    request<{ followup: WorkloadFollowup }>(resource('/api/workload/followups', id), {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  employeeWorkloadSummary: (employeeId: number) =>
    request<{
      employee?: { id: number; employeeCode: string; fullName: string; departmentId: number; departmentCode: string };
      weeklyCapacityHours: number;
      activeAssignedHours: number;
      utilizationPct?: number;
      loadBand?: string;
      tasks: WorkloadTask[];
      checkins: WorkloadCheckin[];
    }>(`${resource('/api/employees', employeeId)}/workload/summary`),

  // Opportunities -----------------------------------------------------------
  opportunities: (params?: {
    search?: string;
    departmentId?: number;
    opportunityType?: string;
    status?: string;
    availableOnly?: boolean;
    skillId?: number;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
    page?: number;
    pageSize?: number;
  }) => request<Paginated<Opportunity>>(`/api/opportunities${buildQuery(params)}`),
  opportunity: (id: number) =>
    request<{ opportunity: Opportunity }>(resource('/api/opportunities', id)),
  createOpportunity: (input: OpportunityInput) =>
    request<{ opportunity: Opportunity }>('/api/opportunities', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updateOpportunity: (id: number, input: Partial<OpportunityInput>) =>
    request<{ opportunity: Opportunity }>(resource('/api/opportunities', id), {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  matches: (params?: {
    employeeId?: number;
    departmentId?: number;
    opportunityId?: number;
    opportunityType?: string;
    minScore?: number;
    page?: number;
    pageSize?: number;
  }) => request<OpportunityMatchResponse>(`/api/opportunities/matches${buildQuery(params)}`),
  convertGapToGoal: (
    opportunityId: number,
    input: { employeeId?: number; skillId: number; title?: string; description?: string; dueDate?: string | null }
  ) =>
    request<{ goal: Goal }>(`${resource('/api/opportunities', opportunityId)}/growth-goals`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  // Recognition -------------------------------------------------------------
  recognitions: (params?: {
    search?: string;
    employeeId?: number;
    departmentId?: number;
    category?: string;
    moderationStatus?: string;
    includeArchived?: boolean;
    fromDate?: string;
    toDate?: string;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
    page?: number;
    pageSize?: number;
  }) => request<Paginated<Recognition>>(`/api/recognitions${buildQuery(params)}`),
  recognition: (id: number) =>
    request<{ recognition: Recognition }>(resource('/api/recognitions', id)),
  createRecognition: (input: RecognitionInput) =>
    request<{ recognition: Recognition }>('/api/recognitions', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  updateRecognition: (id: number, input: Partial<RecognitionInput>) =>
    request<{ recognition: Recognition }>(resource('/api/recognitions', id), {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),
  moderateRecognition: (
    id: number,
    input: { moderationStatus: 'approved' | 'flagged' | 'hidden'; moderationReason?: string | null }
  ) =>
    request<{ recognition: Recognition }>(`${resource('/api/recognitions', id)}/moderate`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  // Audit -------------------------------------------------------------------
  auditLogs: (params?: {
    search?: string;
    action?: string;
    entityType?: string;
    actorEmail?: string;
    fromDate?: string;
    toDate?: string;
    sortBy?: string;
    sortOrder?: 'asc' | 'desc';
    page?: number;
    pageSize?: number;
  }) => request<Paginated<AuditLogEntry>>(`/api/audit-logs${buildQuery(params)}`),
  auditLog: (id: number) =>
    request<{ auditLog: AuditLogEntry }>(resource('/api/audit-logs', id)),
} as const;

export type { Pagination };


export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Administrator',
  manager: 'Manager',
  employee: 'Employee',
};
