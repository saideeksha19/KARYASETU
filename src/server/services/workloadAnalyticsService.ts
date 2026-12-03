import { and, asc, desc, eq, ne } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../../db/schema.ts';
import { enforceWorkloadCheckinPrivacy } from '../middleware/auth.ts';
import type { PublicUser } from './authService.ts';
import { ForbiddenError, NotFoundError } from '../utils/errors.ts';
import { workloadAnalyticsQuerySchema } from '../validation/workload.ts';

const MIN_CHECKIN_CONTRIBUTORS = 3;

function roundTo(val: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

interface CheckinAggregateRow {
  employeeId: number;
  weekStartDate: string;
  regularHours: string;
  overtimeHours: string;
  energyLevel: number;
}

export function computeAggregateCheckinStats(checkins: CheckinAggregateRow[]) {
  const distinctContributors = new Set(checkins.map((c) => c.employeeId)).size;

  if (distinctContributors < MIN_CHECKIN_CONTRIBUTORS) {
    return {
      suppressed: true,
      minimumContributorsRequired: MIN_CHECKIN_CONTRIBUTORS,
      contributorCount: distinctContributors,
      checkinCount: checkins.length,
      suppressionReason:
        'Aggregate check-in statistics are suppressed unless at least 3 distinct employees contribute.',
      averageEnergyLevel: null,
      averageRegularHours: null,
      averageOvertimeHours: null,
      totalOvertimeHours: null,
      weeklyTrends: [],
    };
  }

  const count = checkins.length;
  const sumEnergy = checkins.reduce((s, c) => s + c.energyLevel, 0);
  const sumReg = checkins.reduce((s, c) => s + Number(c.regularHours), 0);
  const sumOt = checkins.reduce((s, c) => s + Number(c.overtimeHours), 0);

  // Group weekly trends and enforce >= 3 distinct contributors per week bucket as well
  const byWeek = new Map<string, CheckinAggregateRow[]>();
  for (const row of checkins) {
    const list = byWeek.get(row.weekStartDate) ?? [];
    list.push(row);
    byWeek.set(row.weekStartDate, list);
  }

  const weeklyTrends = Array.from(byWeek.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([weekStartDate, rows]) => {
      const weekContributors = new Set(rows.map((r) => r.employeeId)).size;
      if (weekContributors < MIN_CHECKIN_CONTRIBUTORS) {
        return {
          weekStartDate,
          suppressed: true,
          contributorCount: weekContributors,
          checkinCount: rows.length,
          averageEnergyLevel: null,
          averageRegularHours: null,
          averageOvertimeHours: null,
        };
      }
      const wCount = rows.length;
      return {
        weekStartDate,
        suppressed: false,
        contributorCount: weekContributors,
        checkinCount: wCount,
        averageEnergyLevel: roundTo(
          rows.reduce((s, r) => s + r.energyLevel, 0) / wCount,
          2
        ),
        averageRegularHours: roundTo(
          rows.reduce((s, r) => s + Number(r.regularHours), 0) / wCount,
          1
        ),
        averageOvertimeHours: roundTo(
          rows.reduce((s, r) => s + Number(r.overtimeHours), 0) / wCount,
          1
        ),
      };
    });

  return {
    suppressed: false,
    minimumContributorsRequired: MIN_CHECKIN_CONTRIBUTORS,
    contributorCount: distinctContributors,
    checkinCount: count,
    suppressionReason: null,
    averageEnergyLevel: count > 0 ? roundTo(sumEnergy / count, 2) : null,
    averageRegularHours: count > 0 ? roundTo(sumReg / count, 1) : null,
    averageOvertimeHours: count > 0 ? roundTo(sumOt / count, 1) : null,
    totalOvertimeHours: roundTo(sumOt, 1),
    weeklyTrends,
  };
}

interface TaskMetricRow {
  employeeId: number;
  estimatedHours: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  status: 'assigned' | 'in_progress' | 'completed';
  dueDate: string | null;
}

function summarizeTasks(tasks: TaskMetricRow[], today: string) {
  const tasksByStatus = {
    assigned: 0,
    in_progress: 0,
    completed: 0,
  };
  const tasksByPriority = {
    low: 0,
    medium: 0,
    high: 0,
    critical: 0,
  };

  let activeTaskCount = 0;
  let overdueTaskCount = 0;
  let activeAssignedHours = 0;
  let totalEstimatedHours = 0;

  for (const t of tasks) {
    tasksByStatus[t.status] += 1;
    tasksByPriority[t.priority] += 1;
    const hrs = Number(t.estimatedHours);
    totalEstimatedHours += hrs;

    if (t.status !== 'completed') {
      activeTaskCount += 1;
      activeAssignedHours += hrs;
      if (t.dueDate !== null && t.dueDate < today) {
        overdueTaskCount += 1;
      }
    }
  }

  return {
    totalTasks: tasks.length,
    activeTaskCount,
    completedTaskCount: tasksByStatus.completed,
    overdueTaskCount,
    activeAssignedHours: roundTo(activeAssignedHours, 1),
    totalEstimatedHours: roundTo(totalEstimatedHours, 1),
    tasksByStatus,
    tasksByPriority,
  };
}

function buildEmployeeWorkloadDistribution(
  employees: Array<{
    id: number;
    employeeCode: string;
    fullName: string;
    departmentId: number;
    weeklyCapacityHours: number;
  }>,
  tasks: TaskMetricRow[],
  deptCodeById: Map<number, string>,
  today: string
) {
  const tasksByEmp = new Map<number, TaskMetricRow[]>();
  for (const t of tasks) {
    const list = tasksByEmp.get(t.employeeId) ?? [];
    list.push(t);
    tasksByEmp.set(t.employeeId, list);
  }

  let overallocatedCount = 0;
  let balancedCount = 0;
  let underutilizedCount = 0;

  const employeeLoad = employees.map((emp) => {
    const empTasks = tasksByEmp.get(emp.id) ?? [];
    const summary = summarizeTasks(empTasks, today);
    const utilizationPct =
      emp.weeklyCapacityHours > 0
        ? roundTo(
            (summary.activeAssignedHours / emp.weeklyCapacityHours) * 100,
            1
          )
        : 0;

    let loadBand: 'overallocated' | 'balanced' | 'underutilized';
    if (utilizationPct > 100) {
      loadBand = 'overallocated';
      overallocatedCount += 1;
    } else if (utilizationPct >= 50) {
      loadBand = 'balanced';
      balancedCount += 1;
    } else {
      loadBand = 'underutilized';
      underutilizedCount += 1;
    }

    return {
      employeeId: emp.id,
      employeeCode: emp.employeeCode,
      fullName: emp.fullName,
      departmentId: emp.departmentId,
      departmentCode: deptCodeById.get(emp.departmentId) ?? '',
      weeklyCapacityHours: emp.weeklyCapacityHours,
      activeTaskCount: summary.activeTaskCount,
      overdueTaskCount: summary.overdueTaskCount,
      activeAssignedHours: summary.activeAssignedHours,
      utilizationPct,
      loadBand,
    };
  });

  employeeLoad.sort((a, b) => b.utilizationPct - a.utilizationPct);

  return {
    distributionSummary: {
      overallocatedCount,
      balancedCount,
      underutilizedCount,
    },
    employeeLoad,
  };
}

export async function getWorkloadAnalyticsOverview(
  database: NodePgDatabase<typeof schema>,
  rawQuery: unknown,
  actor: PublicUser
) {
  if (actor.role === 'employee') {
    throw new ForbiddenError(
      'Organisational workload analytics are restricted to managers and administrators.'
    );
  }

  const query = workloadAnalyticsQuerySchema.parse(rawQuery);
  let scopedDeptId: number | null = null;
  if (actor.role === 'manager') {
    if (actor.departmentId === null) {
      throw new ForbiddenError(
        'Manager account has no assigned department scope.'
      );
    }
    scopedDeptId = actor.departmentId;
  }

  const [depts, nonArchivedEmployees, allTasks, allCheckins] = await Promise.all([
    scopedDeptId !== null
      ? database
          .select()
          .from(schema.departments)
          .where(eq(schema.departments.id, scopedDeptId))
      : database
          .select()
          .from(schema.departments)
          .orderBy(asc(schema.departments.name)),

    scopedDeptId !== null
      ? database
          .select({
            id: schema.employees.id,
            employeeCode: schema.employees.employeeCode,
            fullName: schema.employees.fullName,
            departmentId: schema.employees.departmentId,
            weeklyCapacityHours: schema.employees.weeklyCapacityHours,
            employmentStatus: schema.employees.employmentStatus,
          })
          .from(schema.employees)
          .where(
            and(
              ne(schema.employees.employmentStatus, 'archived'),
              eq(schema.employees.departmentId, scopedDeptId)
            )
          )
      : database
          .select({
            id: schema.employees.id,
            employeeCode: schema.employees.employeeCode,
            fullName: schema.employees.fullName,
            departmentId: schema.employees.departmentId,
            weeklyCapacityHours: schema.employees.weeklyCapacityHours,
            employmentStatus: schema.employees.employmentStatus,
          })
          .from(schema.employees)
          .where(ne(schema.employees.employmentStatus, 'archived')),

    database
      .select({
        employeeId: schema.workloadTasks.employeeId,
        estimatedHours: schema.workloadTasks.estimatedHours,
        priority: schema.workloadTasks.priority,
        status: schema.workloadTasks.status,
        dueDate: schema.workloadTasks.dueDate,
      })
      .from(schema.workloadTasks),

    query.weekStartDate
      ? database
          .select({
            employeeId: schema.workloadCheckins.employeeId,
            weekStartDate: schema.workloadCheckins.weekStartDate,
            regularHours: schema.workloadCheckins.regularHours,
            overtimeHours: schema.workloadCheckins.overtimeHours,
            energyLevel: schema.workloadCheckins.energyLevel,
          })
          .from(schema.workloadCheckins)
          .where(eq(schema.workloadCheckins.weekStartDate, query.weekStartDate))
      : database
          .select({
            employeeId: schema.workloadCheckins.employeeId,
            weekStartDate: schema.workloadCheckins.weekStartDate,
            regularHours: schema.workloadCheckins.regularHours,
            overtimeHours: schema.workloadCheckins.overtimeHours,
            energyLevel: schema.workloadCheckins.energyLevel,
          })
          .from(schema.workloadCheckins),
  ]);

  const empById = new Map(nonArchivedEmployees.map((e) => [e.id, e]));
  const deptCodeById = new Map(depts.map((d) => [d.id, d.code]));

  // Exclude tasks and check-ins belonging to archived employees or outside manager scope
  const scopedTasks = allTasks.filter((t) => empById.has(t.employeeId));
  const scopedCheckins = allCheckins.filter((c) => empById.has(c.employeeId));

  const today = getTodayIsoDate();
  const taskSummary = summarizeTasks(scopedTasks, today);
  const totalWeeklyCapacityHours = nonArchivedEmployees.reduce(
    (s, e) => s + e.weeklyCapacityHours,
    0
  );
  const overallUtilizationPct =
    totalWeeklyCapacityHours > 0
      ? roundTo(
          (taskSummary.activeAssignedHours / totalWeeklyCapacityHours) * 100,
          1
        )
      : 0;

  const { distributionSummary, employeeLoad } =
    buildEmployeeWorkloadDistribution(
      nonArchivedEmployees,
      scopedTasks,
      deptCodeById,
      today
    );

  const checkInOverview = computeAggregateCheckinStats(scopedCheckins);

  const departmentWorkloads = depts.map((dept) => {
    const deptEmps = nonArchivedEmployees.filter(
      (e) => e.departmentId === dept.id
    );
    const deptEmpIds = new Set(deptEmps.map((e) => e.id));
    const deptTasks = scopedTasks.filter((t) => deptEmpIds.has(t.employeeId));
    const deptCheckins = scopedCheckins.filter((c) =>
      deptEmpIds.has(c.employeeId)
    );

    const deptTaskSummary = summarizeTasks(deptTasks, today);
    const deptCapacity = deptEmps.reduce(
      (s, e) => s + e.weeklyCapacityHours,
      0
    );
    const deptUtilPct =
      deptCapacity > 0
        ? roundTo((deptTaskSummary.activeAssignedHours / deptCapacity) * 100, 1)
        : 0;

    return {
      departmentId: dept.id,
      departmentCode: dept.code,
      departmentName: dept.name,
      activeWorkforceCount: deptEmps.length,
      totalWeeklyCapacityHours: deptCapacity,
      utilizationPct: deptUtilPct,
      ...deptTaskSummary,
      checkInAggregates: computeAggregateCheckinStats(deptCheckins),
    };
  });

  return {
    scope: scopedDeptId !== null ? 'department' : 'organization',
    formulas: {
      activeAssignedHours:
        "sum(estimated_hours) for workload_tasks where status != 'completed' and employee is not archived",
      utilizationPct:
        'totalWeeklyCapacityHours > 0 ? (activeAssignedHours / totalWeeklyCapacityHours) * 100 : 0',
      overdueTaskCount:
        "count of tasks where status != 'completed' and due_date < currentDateUTC",
      aggregateCheckInThreshold:
        'Suppressed unless >= 3 distinct non-archived employees contributed; individual aggregate_only contributor identities are never exposed.',
      archivedEmployeesExcluded: true,
    },
    summary: {
      activeWorkforceCount: nonArchivedEmployees.length,
      totalWeeklyCapacityHours,
      utilizationPct: overallUtilizationPct,
      ...taskSummary,
      ...distributionSummary,
    },
    checkInOverview,
    departmentWorkloads,
    workloadDistribution: employeeLoad,
  };
}

export async function getDepartmentWorkloadAnalysis(
  database: NodePgDatabase<typeof schema>,
  departmentId: number,
  rawQuery: unknown,
  actor: PublicUser
) {
  if (actor.role === 'employee') {
    throw new ForbiddenError(
      'Department workload analysis is restricted to managers and administrators.'
    );
  }

  const query = workloadAnalyticsQuerySchema.parse(rawQuery);

  const [department] = await database
    .select()
    .from(schema.departments)
    .where(eq(schema.departments.id, departmentId))
    .limit(1);

  if (!department) {
    throw new NotFoundError('Department not found.');
  }

  if (actor.role === 'manager') {
    if (actor.departmentId === null || actor.departmentId !== departmentId) {
      throw new ForbiddenError(
        'Managers may only view workload analysis for their assigned department.'
      );
    }
  }

  const [deptEmployees, deptTasks, deptCheckins] = await Promise.all([
    database
      .select({
        id: schema.employees.id,
        employeeCode: schema.employees.employeeCode,
        fullName: schema.employees.fullName,
        departmentId: schema.employees.departmentId,
        weeklyCapacityHours: schema.employees.weeklyCapacityHours,
      })
      .from(schema.employees)
      .where(
        and(
          eq(schema.employees.departmentId, departmentId),
          ne(schema.employees.employmentStatus, 'archived')
        )
      )
      .orderBy(asc(schema.employees.fullName)),

    database
      .select({
        employeeId: schema.workloadTasks.employeeId,
        estimatedHours: schema.workloadTasks.estimatedHours,
        priority: schema.workloadTasks.priority,
        status: schema.workloadTasks.status,
        dueDate: schema.workloadTasks.dueDate,
      })
      .from(schema.workloadTasks)
      .innerJoin(
        schema.employees,
        eq(schema.workloadTasks.employeeId, schema.employees.id)
      )
      .where(
        and(
          eq(schema.employees.departmentId, departmentId),
          ne(schema.employees.employmentStatus, 'archived')
        )
      ),

    database
      .select({
        employeeId: schema.workloadCheckins.employeeId,
        weekStartDate: schema.workloadCheckins.weekStartDate,
        regularHours: schema.workloadCheckins.regularHours,
        overtimeHours: schema.workloadCheckins.overtimeHours,
        energyLevel: schema.workloadCheckins.energyLevel,
      })
      .from(schema.workloadCheckins)
      .innerJoin(
        schema.employees,
        eq(schema.workloadCheckins.employeeId, schema.employees.id)
      )
      .where(
        query.weekStartDate
          ? and(
              eq(schema.employees.departmentId, departmentId),
              ne(schema.employees.employmentStatus, 'archived'),
              eq(schema.workloadCheckins.weekStartDate, query.weekStartDate)
            )
          : and(
              eq(schema.employees.departmentId, departmentId),
              ne(schema.employees.employmentStatus, 'archived')
            )
      ),
  ]);

  const today = getTodayIsoDate();
  const taskSummary = summarizeTasks(deptTasks, today);
  const totalWeeklyCapacityHours = deptEmployees.reduce(
    (s, e) => s + e.weeklyCapacityHours,
    0
  );
  const utilizationPct =
    totalWeeklyCapacityHours > 0
      ? roundTo(
          (taskSummary.activeAssignedHours / totalWeeklyCapacityHours) * 100,
          1
        )
      : 0;

  const deptCodeMap = new Map([[department.id, department.code]]);
  const { distributionSummary, employeeLoad } =
    buildEmployeeWorkloadDistribution(
      deptEmployees,
      deptTasks,
      deptCodeMap,
      today
    );

  return {
    department,
    formulas: {
      utilizationPct:
        'totalWeeklyCapacityHours > 0 ? (activeAssignedHours / totalWeeklyCapacityHours) * 100 : 0',
      aggregateCheckInThreshold:
        'Suppressed unless >= 3 distinct non-archived employees contributed.',
      archivedEmployeesExcluded: true,
    },
    activeWorkforceCount: deptEmployees.length,
    totalWeeklyCapacityHours,
    utilizationPct,
    ...taskSummary,
    ...distributionSummary,
    checkInAggregates: computeAggregateCheckinStats(deptCheckins),
    workloadDistribution: employeeLoad,
  };
}

export async function getEmployeeWorkloadSummary(
  database: NodePgDatabase<typeof schema>,
  employeeId: number,
  actor: PublicUser
) {
  const [employee] = await database
    .select({
      id: schema.employees.id,
      employeeCode: schema.employees.employeeCode,
      fullName: schema.employees.fullName,
      departmentId: schema.employees.departmentId,
      departmentCode: schema.departments.code,
      departmentName: schema.departments.name,
      employmentStatus: schema.employees.employmentStatus,
      weeklyCapacityHours: schema.employees.weeklyCapacityHours,
    })
    .from(schema.employees)
    .innerJoin(
      schema.departments,
      eq(schema.employees.departmentId, schema.departments.id)
    )
    .where(eq(schema.employees.id, employeeId))
    .limit(1);

  if (!employee) {
    throw new NotFoundError('Employee record not found.');
  }

  if (actor.role === 'manager') {
    if (
      actor.departmentId === null ||
      actor.departmentId !== employee.departmentId
    ) {
      throw new ForbiddenError(
        'Managers may only view workload summaries for employees in their assigned department.'
      );
    }
  } else if (actor.role === 'employee') {
    if (actor.employeeId === null || actor.employeeId !== employee.id) {
      throw new ForbiddenError(
        'Employees may only view their own workload summary.'
      );
    }
  }

  const [tasksRows, checkinRows, followupRows] = await Promise.all([
    database
      .select()
      .from(schema.workloadTasks)
      .where(eq(schema.workloadTasks.employeeId, employeeId))
      .orderBy(asc(schema.workloadTasks.dueDate), desc(schema.workloadTasks.createdAt)),

    database
      .select()
      .from(schema.workloadCheckins)
      .where(eq(schema.workloadCheckins.employeeId, employeeId))
      .orderBy(desc(schema.workloadCheckins.weekStartDate)),

    database
      .select()
      .from(schema.workloadFollowups)
      .where(eq(schema.workloadFollowups.employeeId, employeeId))
      .orderBy(desc(schema.workloadFollowups.createdAt)),
  ]);

  const today = getTodayIsoDate();
  const taskSummary = summarizeTasks(tasksRows, today);
  const utilizationPct =
    employee.weeklyCapacityHours > 0
      ? roundTo(
          (taskSummary.activeAssignedHours / employee.weeklyCapacityHours) * 100,
          1
        )
      : 0;

  const isOwner = actor.employeeId !== null && actor.employeeId === employee.id;

  // Enforce individual check-in privacy across all rows
  const sanitizedCheckins = checkinRows.map((ci) => {
    const redacted = enforceWorkloadCheckinPrivacy(ci, {
      employeeId: actor.employeeId,
    });
    return {
      ...redacted,
      regularHours: Number(redacted.regularHours),
      overtimeHours: Number(redacted.overtimeHours),
    };
  });

  // For non-owners, compute check-in energy stats ONLY from manager_visible check-ins
  // so aggregate_only energy levels are never leaked through a 1-person average.
  const visibleEnergyCheckins = isOwner
    ? checkinRows
    : checkinRows.filter((c) => c.privacyLevel === 'manager_visible');

  const checkinSummary = {
    totalCheckins: checkinRows.length,
    visibleEnergyCheckinCount: visibleEnergyCheckins.length,
    averageEnergyLevel:
      visibleEnergyCheckins.length > 0
        ? roundTo(
            visibleEnergyCheckins.reduce((s, c) => s + c.energyLevel, 0) /
              visibleEnergyCheckins.length,
            2
          )
        : null,
    averageRegularHours:
      checkinRows.length > 0
        ? roundTo(
            checkinRows.reduce((s, c) => s + Number(c.regularHours), 0) /
              checkinRows.length,
            1
          )
        : null,
    averageOvertimeHours:
      checkinRows.length > 0
        ? roundTo(
            checkinRows.reduce((s, c) => s + Number(c.overtimeHours), 0) /
              checkinRows.length,
            1
          )
        : null,
  };

  // Strip internal manager-only notes & managerUserId for employees
  const sanitizedFollowups = followupRows.map((fu) =>
    actor.role === 'employee'
      ? {
          id: fu.id,
          employeeId: fu.employeeId,
          actionType: fu.actionType,
          status: fu.status,
          resolvedAt: fu.resolvedAt,
          createdAt: fu.createdAt,
          updatedAt: fu.updatedAt,
        }
      : fu
  );

  return {
    employee,
    capacity: {
      weeklyCapacityHours: employee.weeklyCapacityHours,
      activeAssignedHours: taskSummary.activeAssignedHours,
      utilizationPct,
    },
    taskSummary,
    tasks: tasksRows.map((t) => ({
      ...t,
      estimatedHours: Number(t.estimatedHours),
      isOverdue:
        t.status !== 'completed' && t.dueDate !== null && t.dueDate < today,
    })),
    checkinSummary,
    checkins: sanitizedCheckins,
    followups: sanitizedFollowups,
  };
}
