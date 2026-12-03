import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  lte,
  ne,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../../db/schema.ts';
import type { PublicUser } from './authService.ts';
import { getOpportunityMatches } from './opportunityMatcherService.ts';
import {
  getDepartmentSkillsAnalysis,
  getEmployeeSkillGaps,
  getSkillsAnalyticsOverview,
} from './skillsAnalyticsService.ts';
import {
  computeAggregateCheckinStats,
  getDepartmentWorkloadAnalysis,
  getEmployeeWorkloadSummary,
  getWorkloadAnalyticsOverview,
} from './workloadAnalyticsService.ts';
import { ForbiddenError, NotFoundError } from '../utils/errors.ts';
import {
  overviewAnalyticsQuerySchema,
  type OverviewAnalyticsQuery,
} from '../validation/analytics.ts';

function roundTo(val: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

function getTodayUtcDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function minusUtcDays(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

function buildMeta(
  scope: 'organization' | 'department' | 'self',
  departmentId: number | null,
  query: OverviewAnalyticsQuery,
  todayUtc: string
) {
  return {
    scope,
    scopedDepartmentId: departmentId,
    timezone: 'UTC' as const,
    asOfDate: todayUtc,
    filters: {
      departmentId: query.departmentId ?? null,
      fromDate: query.fromDate ?? null,
      toDate: query.toDate ?? null,
      weekStartDate: query.weekStartDate ?? null,
    },
    dateRangeBehavior: {
      appliedTo: [
        'workforce.recentAdditions',
        'recognition',
        'recentActivity',
        'workloadPulse.checkInAggregates (when weekStartDate is omitted)',
      ],
      pointInTimeSections: [
        'workforce.totalsAndDepartments',
        'skillsIntelligence',
        'growthPlans',
        'workloadPulse.capacityAndTasks',
        'opportunityIntelligence',
      ],
    },
    archivedEmployeesExcluded: true,
  };
}

function buildEmptyByCategory() {
  return {
    delivery_impact: 0,
    technical_craft: 0,
    collaboration: 0,
    mentorship: 0,
    innovation: 0,
  };
}

async function buildEmployeePersonalOverview(
  database: NodePgDatabase<typeof schema>,
  actor: PublicUser,
  query: OverviewAnalyticsQuery,
  todayUtc: string
) {
  if (actor.employeeId === null) {
    throw new ForbiddenError(
      'Employee account has no linked employee profile.'
    );
  }
  if (query.departmentId !== undefined) {
    throw new ForbiddenError(
      'Employees may not query organisation or department analytics.'
    );
  }

  const [employee] = await database
    .select({
      id: schema.employees.id,
      employeeCode: schema.employees.employeeCode,
      fullName: schema.employees.fullName,
      departmentId: schema.employees.departmentId,
      departmentCode: schema.departments.code,
      departmentName: schema.departments.name,
      designation: schema.employees.designation,
      employmentStatus: schema.employees.employmentStatus,
      joiningDate: schema.employees.joiningDate,
      weeklyCapacityHours: schema.employees.weeklyCapacityHours,
    })
    .from(schema.employees)
    .innerJoin(
      schema.departments,
      eq(schema.employees.departmentId, schema.departments.id)
    )
    .where(eq(schema.employees.id, actor.employeeId))
    .limit(1);

  if (!employee) {
    throw new NotFoundError('Employee record not found.');
  }

  const recConditions: SQL[] = [
    eq(schema.recognitions.recipientEmployeeId, employee.id),
    eq(schema.recognitions.moderationStatus, 'approved'),
  ];
  if (query.fromDate) {
    recConditions.push(
      gte(
        schema.recognitions.createdAt,
        new Date(`${query.fromDate}T00:00:00.000Z`)
      )
    );
  }
  if (query.toDate) {
    recConditions.push(
      lte(
        schema.recognitions.createdAt,
        new Date(`${query.toDate}T23:59:59.999Z`)
      )
    );
  }

  const [
    skillGapData,
    empSkillsRows,
    catalogCountRow,
    goalRows,
    workloadSummary,
    openOppRows,
    matchResult,
    recCategoryRows,
    recTrendRows,
    recentRecRows,
  ] = await Promise.all([
    getEmployeeSkillGaps(database, employee.id, actor),

    database
      .select({
        skillId: schema.skillsCatalog.id,
        skillName: schema.skillsCatalog.name,
        category: schema.skillsCatalog.category,
        proficiencyLevel: schema.employeeSkills.proficiencyLevel,
        yearsExperience: schema.employeeSkills.yearsExperience,
      })
      .from(schema.employeeSkills)
      .innerJoin(
        schema.skillsCatalog,
        eq(schema.employeeSkills.skillId, schema.skillsCatalog.id)
      )
      .where(eq(schema.employeeSkills.employeeId, employee.id))
      .orderBy(
        desc(schema.employeeSkills.proficiencyLevel),
        asc(schema.skillsCatalog.name)
      ),

    database
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.skillsCatalog),

    database
      .select({
        id: schema.developmentGoals.id,
        title: schema.developmentGoals.title,
        status: schema.developmentGoals.status,
        progressPct: schema.developmentGoals.progressPct,
        dueDate: schema.developmentGoals.dueDate,
        targetSkillId: schema.developmentGoals.targetSkillId,
      })
      .from(schema.developmentGoals)
      .where(eq(schema.developmentGoals.employeeId, employee.id))
      .orderBy(desc(schema.developmentGoals.updatedAt)),

    getEmployeeWorkloadSummary(database, employee.id, actor),

    database
      .select({
        opportunityType: schema.internalOpportunities.opportunityType,
        count: sql<number>`count(*)::int`,
      })
      .from(schema.internalOpportunities)
      .where(eq(schema.internalOpportunities.status, 'open'))
      .groupBy(schema.internalOpportunities.opportunityType),

    getOpportunityMatches(database, { page: 1, pageSize: 5 }, actor),

    database
      .select({
        category: schema.recognitions.category,
        count: sql<number>`count(*)::int`,
      })
      .from(schema.recognitions)
      .where(and(...recConditions))
      .groupBy(schema.recognitions.category),

    database
      .select({
        month: sql<string>`to_char(${schema.recognitions.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM')`,
        count: sql<number>`count(*)::int`,
      })
      .from(schema.recognitions)
      .where(and(...recConditions))
      .groupBy(
        sql`to_char(${schema.recognitions.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM')`
      )
      .orderBy(
        asc(
          sql`to_char(${schema.recognitions.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM')`
        )
      ),

    database
      .select({
        id: schema.recognitions.id,
        category: schema.recognitions.category,
        title: schema.recognitions.title,
        message: schema.recognitions.message,
        createdAt: schema.recognitions.createdAt,
      })
      .from(schema.recognitions)
      .where(and(...recConditions))
      .orderBy(desc(schema.recognitions.createdAt), desc(schema.recognitions.id))
      .limit(5),
  ]);

  // Milestones for employee's goals
  const goalIds = goalRows.map((g) => g.id);
  const milestoneAgg =
    goalIds.length > 0
      ? await database
          .select({
            totalMilestones: sql<number>`count(*)::int`,
            completedMilestones: sql<number>`count(*) filter (where ${schema.learningMilestones.isCompleted} = true)::int`,
          })
          .from(schema.learningMilestones)
          .where(inArray(schema.learningMilestones.goalId, goalIds))
      : [{ totalMilestones: 0, completedMilestones: 0 }];

  const totalMilestones = milestoneAgg[0]?.totalMilestones ?? 0;
  const completedMilestones = milestoneAgg[0]?.completedMilestones ?? 0;
  const pendingMilestones = totalMilestones - completedMilestones;

  const byGoalStatus = {
    not_started: 0,
    in_progress: 0,
    paused: 0,
    completed: 0,
  };
  let overdueActiveGoalsCount = 0;
  let progressSum = 0;
  for (const g of goalRows) {
    byGoalStatus[g.status] += 1;
    progressSum += g.progressPct;
    if (g.status !== 'completed' && g.dueDate !== null && g.dueDate < todayUtc) {
      overdueActiveGoalsCount += 1;
    }
  }
  const totalGoals = goalRows.length;
  const completedGoals = byGoalStatus.completed;
  const activeGoals = totalGoals - completedGoals;

  const utilizationPct = workloadSummary.capacity.utilizationPct;
  const loadBand: 'overallocated' | 'balanced' | 'underutilized' =
    utilizationPct > 100
      ? 'overallocated'
      : utilizationPct >= 50
        ? 'balanced'
        : 'underutilized';

  const openByType = { role: 0, project: 0, mentorship: 0 };
  let openOpportunities = 0;
  for (const r of openOppRows) {
    openByType[r.opportunityType] = r.count;
    openOpportunities += r.count;
  }

  const recByCategory = buildEmptyByCategory();
  let approvedRecCount = 0;
  for (const r of recCategoryRows) {
    recByCategory[r.category] = r.count;
    approvedRecCount += r.count;
  }

  return {
    meta: buildMeta('self', employee.departmentId, query, todayUtc),
    profile: employee,
    workforce: null,
    skillsIntelligence: {
      totalCatalogSkills: catalogCountRow[0]?.count ?? 0,
      assignedSkillCount: empSkillsRows.length,
      departmentTargetCount:
        skillGapData.gaps.length + skillGapData.metTargets.length,
      targetsMetCount: skillGapData.metTargets.length,
      skillGapCount: skillGapData.gaps.length,
      skills: empSkillsRows.map((s) => ({
        ...s,
        yearsExperience: Number(s.yearsExperience),
      })),
      gaps: skillGapData.gaps,
      metTargets: skillGapData.metTargets,
    },
    growthPlans: {
      totalGoals,
      activeGoals,
      completedGoals,
      byStatus: byGoalStatus,
      goalCompletionRatePct:
        totalGoals > 0 ? roundTo((completedGoals / totalGoals) * 100, 1) : 0,
      averageGoalProgressPct:
        totalGoals > 0 ? roundTo(progressSum / totalGoals, 1) : 0,
      overdueActiveGoalsCount,
      milestones: {
        totalMilestones,
        completedMilestones,
        pendingMilestones,
        completionRatePct:
          totalMilestones > 0
            ? roundTo((completedMilestones / totalMilestones) * 100, 1)
            : 0,
      },
      goals: goalRows.slice(0, 10),
    },
    workloadPulse: {
      weeklyCapacityHours: workloadSummary.capacity.weeklyCapacityHours,
      activeAssignedHours: workloadSummary.capacity.activeAssignedHours,
      utilizationPct,
      loadBand,
      taskSummary: workloadSummary.taskSummary,
      checkinSummary: workloadSummary.checkinSummary,
      followupSummary: {
        totalCount: workloadSummary.followups.length,
        plannedCount: workloadSummary.followups.filter(
          (f) => f.status === 'planned'
        ).length,
        inProgressCount: workloadSummary.followups.filter(
          (f) => f.status === 'in_progress'
        ).length,
        completedCount: workloadSummary.followups.filter(
          (f) => f.status === 'completed'
        ).length,
      },
    },
    opportunityIntelligence: {
      openOpportunities,
      openByType,
      totalMatchingOpportunities: matchResult.pagination.totalItems,
      recommendedMatches: matchResult.items.map((m) => ({
        opportunityId: m.opportunity.id,
        opportunityTitle: m.opportunity.title,
        opportunityType: m.opportunity.opportunityType,
        departmentId: m.opportunity.departmentId,
        departmentCode: m.opportunity.departmentCode,
        departmentName: m.opportunity.departmentName,
        matchScore: m.matchScore,
        suitabilityStatus: m.workloadSuitability.status,
        explanation: m.explanation,
        skillGapsCount: m.employeeSkillGaps.length,
      })),
    },
    recognition: {
      approvedCount: approvedRecCount,
      byCategory: recByCategory,
      recentApproved: recentRecRows,
      monthlyTrends: recTrendRows,
    },
    recentActivity: {
      accessible: false,
      scope: 'restricted' as const,
      reason: 'Audit history summaries are restricted to administrators.',
      items: [],
    },
  };
}

export async function getOverviewAnalytics(
  database: NodePgDatabase<typeof schema>,
  rawQuery: unknown,
  actor: PublicUser
) {
  const query = overviewAnalyticsQuerySchema.parse(rawQuery);
  const todayUtc = getTodayUtcDate();

  if (actor.role === 'employee') {
    return buildEmployeePersonalOverview(database, actor, query, todayUtc);
  }

  let scopedDeptId: number | null = null;
  if (actor.role === 'manager') {
    if (actor.departmentId === null) {
      throw new ForbiddenError(
        'Manager account has no assigned department scope.'
      );
    }
    if (
      query.departmentId !== undefined &&
      query.departmentId !== actor.departmentId
    ) {
      throw new ForbiddenError(
        'Managers may only view overview analytics for their assigned department.'
      );
    }
    scopedDeptId = actor.departmentId;
  } else if (query.departmentId !== undefined) {
    const [dept] = await database
      .select({ id: schema.departments.id })
      .from(schema.departments)
      .where(eq(schema.departments.id, query.departmentId))
      .limit(1);
    if (!dept) {
      throw new NotFoundError('Department not found.');
    }
    scopedDeptId = query.departmentId;
  }

  const scope: 'organization' | 'department' =
    scopedDeptId !== null ? 'department' : 'organization';

  // Workforce conditions
  const empScopeCondition =
    scopedDeptId !== null
      ? eq(schema.employees.departmentId, scopedDeptId)
      : undefined;
  const nonArchivedEmpCondition =
    scopedDeptId !== null
      ? and(
          ne(schema.employees.employmentStatus, 'archived'),
          eq(schema.employees.departmentId, scopedDeptId)
        )
      : ne(schema.employees.employmentStatus, 'archived');

  const recentEnd = query.toDate ?? todayUtc;
  // When only an end date is supplied, anchor the default lookback window to
  // that date instead of today so historical range queries stay consistent.
  const recentStart = query.fromDate ?? minusUtcDays(recentEnd, 30);
  const recentAdditionsCondition = and(
    nonArchivedEmpCondition,
    gte(schema.employees.joiningDate, recentStart),
    lte(schema.employees.joiningDate, recentEnd)
  );

  // Recognition conditions (strictly approved & non-archived recipients)
  const recConditions: SQL[] = [
    ne(schema.employees.employmentStatus, 'archived'),
    eq(schema.recognitions.moderationStatus, 'approved'),
  ];
  if (scopedDeptId !== null) {
    recConditions.push(eq(schema.employees.departmentId, scopedDeptId));
  }
  if (query.fromDate) {
    recConditions.push(
      gte(
        schema.recognitions.createdAt,
        new Date(`${query.fromDate}T00:00:00.000Z`)
      )
    );
  }
  if (query.toDate) {
    recConditions.push(
      lte(
        schema.recognitions.createdAt,
        new Date(`${query.toDate}T23:59:59.999Z`)
      )
    );
  }

  // Audit conditions (admin only)
  const auditConditions: SQL[] = [];
  if (query.fromDate) {
    auditConditions.push(
      gte(schema.auditLogs.createdAt, new Date(`${query.fromDate}T00:00:00.000Z`))
    );
  }
  if (query.toDate) {
    auditConditions.push(
      lte(schema.auditLogs.createdAt, new Date(`${query.toDate}T23:59:59.999Z`))
    );
  }

  const useDateBoundedCheckins =
    !query.weekStartDate && (Boolean(query.fromDate) || Boolean(query.toDate));
  const checkinDateConditions: SQL[] = [
    ne(schema.employees.employmentStatus, 'archived'),
  ];
  if (scopedDeptId !== null) {
    checkinDateConditions.push(eq(schema.employees.departmentId, scopedDeptId));
  }
  if (query.fromDate) {
    checkinDateConditions.push(
      gte(schema.workloadCheckins.weekStartDate, query.fromDate)
    );
  }
  if (query.toDate) {
    checkinDateConditions.push(
      lte(schema.workloadCheckins.weekStartDate, query.toDate)
    );
  }

  const [
    statusCountsRows,
    deptBreakdownRows,
    recentAdditionRows,
    recentAdditionCountRow,
    skillsData,
    catalogCountForDept,
    goalAggRows,
    milestoneAggRows,
    workloadData,
    dateBoundedCheckinRows,
    oppGroupedRows,
    matchResult,
    recCategoryRows,
    recTrendRows,
    recentRecRows,
    recentAuditRows,
  ] = await Promise.all([
    // 1. Workforce status counts
    database
      .select({
        employmentStatus: schema.employees.employmentStatus,
        count: sql<number>`count(*)::int`,
      })
      .from(schema.employees)
      .where(empScopeCondition)
      .groupBy(schema.employees.employmentStatus),

    // 2. Workforce by department (excluding archived)
    database
      .select({
        departmentId: schema.departments.id,
        departmentCode: schema.departments.code,
        departmentName: schema.departments.name,
        activeCount: sql<number>`count(${schema.employees.id}) filter (where ${schema.employees.employmentStatus} = 'active')::int`,
        onLeaveCount: sql<number>`count(${schema.employees.id}) filter (where ${schema.employees.employmentStatus} = 'on_leave')::int`,
        totalWorkforceCount: sql<number>`count(${schema.employees.id})::int`,
      })
      .from(schema.departments)
      .leftJoin(
        schema.employees,
        and(
          eq(schema.employees.departmentId, schema.departments.id),
          ne(schema.employees.employmentStatus, 'archived')
        )
      )
      .where(
        scopedDeptId !== null
          ? eq(schema.departments.id, scopedDeptId)
          : undefined
      )
      .groupBy(schema.departments.id)
      .orderBy(asc(schema.departments.name)),

    // 3a. Recent additions list
    database
      .select({
        id: schema.employees.id,
        employeeCode: schema.employees.employeeCode,
        fullName: schema.employees.fullName,
        departmentId: schema.employees.departmentId,
        departmentCode: schema.departments.code,
        departmentName: schema.departments.name,
        designation: schema.employees.designation,
        joiningDate: schema.employees.joiningDate,
        employmentStatus: schema.employees.employmentStatus,
      })
      .from(schema.employees)
      .innerJoin(
        schema.departments,
        eq(schema.employees.departmentId, schema.departments.id)
      )
      .where(recentAdditionsCondition)
      .orderBy(desc(schema.employees.joiningDate), desc(schema.employees.id))
      .limit(10),

    // 3b. Recent additions count
    database
      .select({ count: sql<number>`count(*)::int` })
      .from(schema.employees)
      .where(recentAdditionsCondition),

    // 4. Skills analytics (reusing existing service)
    scopedDeptId !== null
      ? getDepartmentSkillsAnalysis(database, scopedDeptId, actor)
      : getSkillsAnalyticsOverview(database, actor),

    scopedDeptId !== null
      ? database
          .select({ count: sql<number>`count(*)::int` })
          .from(schema.skillsCatalog)
      : Promise.resolve(null),

    // 5. Growth plans aggregation (excluding archived employees)
    database
      .select({
        totalGoals: sql<number>`count(*)::int`,
        notStartedGoals: sql<number>`count(*) filter (where ${schema.developmentGoals.status} = 'not_started')::int`,
        inProgressGoals: sql<number>`count(*) filter (where ${schema.developmentGoals.status} = 'in_progress')::int`,
        pausedGoals: sql<number>`count(*) filter (where ${schema.developmentGoals.status} = 'paused')::int`,
        completedGoals: sql<number>`count(*) filter (where ${schema.developmentGoals.status} = 'completed')::int`,
        overdueActiveGoalsCount: sql<number>`count(*) filter (where ${schema.developmentGoals.status} <> 'completed' and ${schema.developmentGoals.dueDate} < ${todayUtc})::int`,
        avgProgressPct: sql<number>`coalesce(round(avg(${schema.developmentGoals.progressPct})::numeric, 1), 0)::float8`,
      })
      .from(schema.developmentGoals)
      .innerJoin(
        schema.employees,
        eq(schema.developmentGoals.employeeId, schema.employees.id)
      )
      .where(nonArchivedEmpCondition),

    // 6. Milestone aggregation (excluding archived employees)
    database
      .select({
        totalMilestones: sql<number>`count(*)::int`,
        completedMilestones: sql<number>`count(*) filter (where ${schema.learningMilestones.isCompleted} = true)::int`,
      })
      .from(schema.learningMilestones)
      .innerJoin(
        schema.developmentGoals,
        eq(schema.learningMilestones.goalId, schema.developmentGoals.id)
      )
      .innerJoin(
        schema.employees,
        eq(schema.developmentGoals.employeeId, schema.employees.id)
      )
      .where(nonArchivedEmpCondition),

    // 7. Workload pulse (reusing existing analytics service)
    scopedDeptId !== null
      ? getDepartmentWorkloadAnalysis(
          database,
          scopedDeptId,
          { weekStartDate: query.weekStartDate },
          actor
        )
      : getWorkloadAnalyticsOverview(
          database,
          { weekStartDate: query.weekStartDate },
          actor
        ),

    useDateBoundedCheckins
      ? database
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
          .where(and(...checkinDateConditions))
      : Promise.resolve(null),

    // 8. Opportunities grouped counts
    database
      .select({
        departmentId: schema.departments.id,
        departmentCode: schema.departments.code,
        departmentName: schema.departments.name,
        status: schema.internalOpportunities.status,
        opportunityType: schema.internalOpportunities.opportunityType,
        count: sql<number>`count(*)::int`,
      })
      .from(schema.internalOpportunities)
      .innerJoin(
        schema.departments,
        eq(schema.internalOpportunities.departmentId, schema.departments.id)
      )
      .where(
        scopedDeptId !== null
          ? eq(schema.internalOpportunities.departmentId, scopedDeptId)
          : undefined
      )
      .groupBy(
        schema.departments.id,
        schema.internalOpportunities.status,
        schema.internalOpportunities.opportunityType
      ),

    // 9. Matching insights (reusing existing matcher service)
    getOpportunityMatches(
      database,
      {
        page: 1,
        pageSize: 5,
        ...(scopedDeptId !== null ? { departmentId: scopedDeptId } : {}),
      },
      actor
    ),

    // 10. Approved recognitions by category
    database
      .select({
        category: schema.recognitions.category,
        count: sql<number>`count(*)::int`,
      })
      .from(schema.recognitions)
      .innerJoin(
        schema.employees,
        eq(schema.recognitions.recipientEmployeeId, schema.employees.id)
      )
      .where(and(...recConditions))
      .groupBy(schema.recognitions.category),

    // 11. Approved recognitions monthly trends (UTC)
    database
      .select({
        month: sql<string>`to_char(${schema.recognitions.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM')`,
        count: sql<number>`count(*)::int`,
      })
      .from(schema.recognitions)
      .innerJoin(
        schema.employees,
        eq(schema.recognitions.recipientEmployeeId, schema.employees.id)
      )
      .where(and(...recConditions))
      .groupBy(
        sql`to_char(${schema.recognitions.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM')`
      )
      .orderBy(
        asc(
          sql`to_char(${schema.recognitions.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM')`
        )
      ),

    // 12. Recent approved recognitions
    database
      .select({
        id: schema.recognitions.id,
        recipientEmployeeId: schema.recognitions.recipientEmployeeId,
        recipientEmployeeCode: schema.employees.employeeCode,
        recipientName: schema.employees.fullName,
        departmentId: schema.employees.departmentId,
        departmentCode: schema.departments.code,
        category: schema.recognitions.category,
        title: schema.recognitions.title,
        createdAt: schema.recognitions.createdAt,
      })
      .from(schema.recognitions)
      .innerJoin(
        schema.employees,
        eq(schema.recognitions.recipientEmployeeId, schema.employees.id)
      )
      .innerJoin(
        schema.departments,
        eq(schema.employees.departmentId, schema.departments.id)
      )
      .where(and(...recConditions))
      .orderBy(desc(schema.recognitions.createdAt), desc(schema.recognitions.id))
      .limit(5),

    // 13. Safe recent activity (admin only)
    actor.role === 'admin'
      ? database
          .select({
            id: schema.auditLogs.id,
            actorUserId: schema.auditLogs.actorUserId,
            actorEmail: schema.auditLogs.actorEmail,
            actorRole: schema.auditLogs.actorRole,
            actorName: schema.users.fullName,
            entityType: schema.auditLogs.entityType,
            entityId: schema.auditLogs.entityId,
            entityLabel: schema.auditLogs.entityLabel,
            action: schema.auditLogs.action,
            createdAt: schema.auditLogs.createdAt,
          })
          .from(schema.auditLogs)
          .leftJoin(
            schema.users,
            eq(schema.auditLogs.actorUserId, schema.users.id)
          )
          .where(
            auditConditions.length > 0 ? and(...auditConditions) : undefined
          )
          .orderBy(desc(schema.auditLogs.createdAt), desc(schema.auditLogs.id))
          .limit(10)
      : Promise.resolve(null),
  ]);

  // Format workforce
  const statusMap = { active: 0, on_leave: 0, archived: 0 };
  for (const row of statusCountsRows) {
    statusMap[row.employmentStatus] = row.count;
  }
  const totalNonArchivedWorkforce = statusMap.active + statusMap.on_leave;

  // Format skills intelligence uniformly whether org-wide or single-department
  const skillsSection = (() => {
    if ('summary' in skillsData) {
      const deptTargetsWithTargets = skillsData.departmentCoverage.filter(
        (d) => d.targetsCount > 0
      );
      const overallAverageCoveragePct =
        deptTargetsWithTargets.length > 0
          ? roundTo(
              deptTargetsWithTargets.reduce(
                (s, d) => s + d.avgCoveragePct,
                0
              ) / deptTargetsWithTargets.length,
              1
            )
          : 0;
      const overallTargetMetCoveragePct =
        deptTargetsWithTargets.length > 0
          ? roundTo(
              deptTargetsWithTargets.reduce(
                (s, d) => s + d.avgTargetMetCoveragePct,
                0
              ) / deptTargetsWithTargets.length,
              1
            )
          : 0;

      return {
        totalCatalogSkills: skillsData.summary.totalCatalogSkills,
        totalSkillAssignments: skillsData.summary.totalSkillAssignments,
        skillsRequiringDevelopmentCount:
          skillsData.summary.skillsRequiringDevelopmentCount,
        overallAverageCoveragePct,
        overallTargetMetCoveragePct,
        departmentCoverage: skillsData.departmentCoverage,
        topSkills: skillsData.skillDistribution
          .slice()
          .sort((a, b) => b.employeeCount - a.employeeCount)
          .slice(0, 8)
          .map((s) => ({
            skillId: s.skillId,
            skillName: s.skillName,
            category: s.category,
            employeeCount: s.employeeCount,
            workforceCoveragePct: s.workforceCoveragePct,
            averageProficiency: s.averageProficiency,
          })),
        highestPrioritySkillGaps: skillsData.largestSkillGaps.slice(0, 10),
      };
    }

    const targetsCount = skillsData.targetGaps.length;
    const overallAverageCoveragePct =
      targetsCount > 0
        ? roundTo(
            skillsData.targetGaps.reduce((s, g) => s + g.coveragePct, 0) /
              targetsCount,
            1
          )
        : 0;
    const overallTargetMetCoveragePct =
      targetsCount > 0
        ? roundTo(
            skillsData.targetGaps.reduce(
              (s, g) => s + g.targetMetCoveragePct,
              0
            ) / targetsCount,
            1
          )
        : 0;
    const targetsMetCount = skillsData.targetGaps.filter(
      (g) => !g.requiresDevelopment
    ).length;
    const gapsOnly = skillsData.targetGaps.filter((g) => g.requiresDevelopment);

    return {
      totalCatalogSkills: catalogCountForDept?.[0]?.count ?? 0,
      totalSkillAssignments: skillsData.departmentSkillDistribution.reduce(
        (s, d) => s + d.employeeCount,
        0
      ),
      skillsRequiringDevelopmentCount: new Set(gapsOnly.map((g) => g.skillId))
        .size,
      overallAverageCoveragePct,
      overallTargetMetCoveragePct,
      departmentCoverage: [
        {
          departmentId: skillsData.department.id,
          departmentCode: skillsData.department.code,
          departmentName: skillsData.department.name,
          activeWorkforceCount: skillsData.activeWorkforceCount,
          targetsCount,
          targetsMetCount,
          avgCoveragePct: overallAverageCoveragePct,
          avgTargetMetCoveragePct: overallTargetMetCoveragePct,
        },
      ],
      topSkills: skillsData.departmentSkillDistribution.slice(0, 8).map((s) => ({
        skillId: s.skillId,
        skillName: s.skillName,
        category: s.category,
        employeeCount: s.employeeCount,
        workforceCoveragePct: s.coveragePct,
        averageProficiency: s.averageProficiency,
      })),
      highestPrioritySkillGaps: gapsOnly.slice(0, 10),
    };
  })();

  // Format growth plans
  const gAgg = goalAggRows[0] ?? {
    totalGoals: 0,
    notStartedGoals: 0,
    inProgressGoals: 0,
    pausedGoals: 0,
    completedGoals: 0,
    overdueActiveGoalsCount: 0,
    avgProgressPct: 0,
  };
  const mAgg = milestoneAggRows[0] ?? {
    totalMilestones: 0,
    completedMilestones: 0,
  };
  const activeGoals =
    gAgg.notStartedGoals + gAgg.inProgressGoals + gAgg.pausedGoals;

  // Format workload pulse uniformly
  const workloadSection = (() => {
    const checkInAggregates =
      dateBoundedCheckinRows !== null
        ? computeAggregateCheckinStats(dateBoundedCheckinRows)
        : 'checkInOverview' in workloadData
          ? workloadData.checkInOverview
          : workloadData.checkInAggregates;

    if ('summary' in workloadData) {
      return {
        activeWorkforceCount: workloadData.summary.activeWorkforceCount,
        totalWeeklyCapacityHours: workloadData.summary.totalWeeklyCapacityHours,
        totalActiveAssignedHours: workloadData.summary.activeAssignedHours,
        overallUtilizationPct: workloadData.summary.utilizationPct,
        distributionSummary: {
          overallocatedCount: workloadData.summary.overallocatedCount,
          balancedCount: workloadData.summary.balancedCount,
          underutilizedCount: workloadData.summary.underutilizedCount,
        },
        taskSummary: {
          totalTasks: workloadData.summary.totalTasks,
          activeTaskCount: workloadData.summary.activeTaskCount,
          completedTaskCount: workloadData.summary.completedTaskCount,
          overdueTaskCount: workloadData.summary.overdueTaskCount,
          tasksByStatus: workloadData.summary.tasksByStatus,
          tasksByPriority: workloadData.summary.tasksByPriority,
        },
        departmentWorkloads: workloadData.departmentWorkloads.map((d) => ({
          departmentId: d.departmentId,
          departmentCode: d.departmentCode,
          departmentName: d.departmentName,
          activeWorkforceCount: d.activeWorkforceCount,
          totalWeeklyCapacityHours: d.totalWeeklyCapacityHours,
          activeAssignedHours: d.activeAssignedHours,
          utilizationPct: d.utilizationPct,
          overdueTaskCount: d.overdueTaskCount,
        })),
        checkInAggregates,
      };
    }

    return {
      activeWorkforceCount: workloadData.activeWorkforceCount,
      totalWeeklyCapacityHours: workloadData.totalWeeklyCapacityHours,
      totalActiveAssignedHours: workloadData.activeAssignedHours,
      overallUtilizationPct: workloadData.utilizationPct,
      distributionSummary: {
        overallocatedCount: workloadData.overallocatedCount,
        balancedCount: workloadData.balancedCount,
        underutilizedCount: workloadData.underutilizedCount,
      },
      taskSummary: {
        totalTasks: workloadData.totalTasks,
        activeTaskCount: workloadData.activeTaskCount,
        completedTaskCount: workloadData.completedTaskCount,
        overdueTaskCount: workloadData.overdueTaskCount,
        tasksByStatus: workloadData.tasksByStatus,
        tasksByPriority: workloadData.tasksByPriority,
      },
      departmentWorkloads: [
        {
          departmentId: workloadData.department.id,
          departmentCode: workloadData.department.code,
          departmentName: workloadData.department.name,
          activeWorkforceCount: workloadData.activeWorkforceCount,
          totalWeeklyCapacityHours: workloadData.totalWeeklyCapacityHours,
          activeAssignedHours: workloadData.activeAssignedHours,
          utilizationPct: workloadData.utilizationPct,
          overdueTaskCount: workloadData.overdueTaskCount,
        },
      ],
      checkInAggregates,
    };
  })();

  // Format opportunities
  const oppByStatus = { open: 0, filled: 0, closed: 0 };
  const openByType = { role: 0, project: 0, mentorship: 0 };
  const totalByType = { role: 0, project: 0, mentorship: 0 };
  const oppDeptMap = new Map<
    number,
    {
      departmentId: number;
      departmentCode: string;
      departmentName: string;
      openCount: number;
      totalCount: number;
    }
  >();

  let totalOpportunities = 0;
  for (const row of oppGroupedRows) {
    totalOpportunities += row.count;
    oppByStatus[row.status] += row.count;
    totalByType[row.opportunityType] += row.count;
    if (row.status === 'open') {
      openByType[row.opportunityType] += row.count;
    }
    const deptEntry = oppDeptMap.get(row.departmentId) ?? {
      departmentId: row.departmentId,
      departmentCode: row.departmentCode,
      departmentName: row.departmentName,
      openCount: 0,
      totalCount: 0,
    };
    deptEntry.totalCount += row.count;
    if (row.status === 'open') {
      deptEntry.openCount += row.count;
    }
    oppDeptMap.set(row.departmentId, deptEntry);
  }

  // Format recognition
  const recByCategory = buildEmptyByCategory();
  let approvedRecCount = 0;
  for (const row of recCategoryRows) {
    recByCategory[row.category] = row.count;
    approvedRecCount += row.count;
  }

  return {
    meta: buildMeta(scope, scopedDeptId, query, todayUtc),
    workforce: {
      totalActiveEmployees: statusMap.active,
      totalOnLeaveEmployees: statusMap.on_leave,
      totalWorkforceCount: totalNonArchivedWorkforce,
      archivedExcludedCount: statusMap.archived,
      byEmploymentStatus: {
        active: statusMap.active,
        on_leave: statusMap.on_leave,
      },
      byDepartment: deptBreakdownRows,
      recentAdditions: {
        windowStart: recentStart,
        windowEnd: recentEnd,
        totalCount: recentAdditionCountRow[0]?.count ?? 0,
        items: recentAdditionRows,
      },
    },
    skillsIntelligence: skillsSection,
    growthPlans: {
      totalGoals: gAgg.totalGoals,
      activeGoals,
      completedGoals: gAgg.completedGoals,
      byStatus: {
        not_started: gAgg.notStartedGoals,
        in_progress: gAgg.inProgressGoals,
        paused: gAgg.pausedGoals,
        completed: gAgg.completedGoals,
      },
      goalCompletionRatePct:
        gAgg.totalGoals > 0
          ? roundTo((gAgg.completedGoals / gAgg.totalGoals) * 100, 1)
          : 0,
      averageGoalProgressPct: Number(gAgg.avgProgressPct ?? 0),
      overdueActiveGoalsCount: gAgg.overdueActiveGoalsCount,
      milestones: {
        totalMilestones: mAgg.totalMilestones,
        completedMilestones: mAgg.completedMilestones,
        pendingMilestones: mAgg.totalMilestones - mAgg.completedMilestones,
        completionRatePct:
          mAgg.totalMilestones > 0
            ? roundTo(
                (mAgg.completedMilestones / mAgg.totalMilestones) * 100,
                1
              )
            : 0,
      },
    },
    workloadPulse: workloadSection,
    opportunityIntelligence: {
      totalOpportunities,
      openOpportunities: oppByStatus.open,
      byStatus: oppByStatus,
      openByType,
      byType: totalByType,
      byDepartment: Array.from(oppDeptMap.values()).sort((a, b) =>
        a.departmentName.localeCompare(b.departmentName)
      ),
      matchingInsights: {
        totalEligibleOpenMatches: matchResult.pagination.totalItems,
        topMatches: matchResult.items.map((m) => ({
          opportunityId: m.opportunity.id,
          opportunityTitle: m.opportunity.title,
          opportunityType: m.opportunity.opportunityType,
          departmentCode: m.opportunity.departmentCode,
          employeeId: m.employee.id,
          employeeCode: m.employee.employeeCode,
          employeeName: m.employee.fullName,
          matchScore: m.matchScore,
          suitabilityStatus: m.workloadSuitability.status,
          explanation: m.explanation,
        })),
      },
    },
    recognition: {
      approvedCount: approvedRecCount,
      byCategory: recByCategory,
      recentApproved: recentRecRows,
      monthlyTrends: recTrendRows,
    },
    recentActivity:
      actor.role === 'admin'
        ? {
            accessible: true,
            scope: 'organization' as const,
            items: (recentAuditRows ?? []).map((row) => ({
              id: row.id,
              actorUserId: row.actorUserId,
              actorEmail: row.actorEmail,
              actorRole: row.actorRole,
              actorName: row.actorName ?? null,
              entityType: row.entityType,
              entityId: row.entityId,
              entityLabel: row.entityLabel,
              action: row.action,
              createdAt: row.createdAt,
            })),
          }
        : {
            accessible: false,
            scope: 'restricted' as const,
            reason: 'Audit history summaries are restricted to administrators.',
            items: [],
          },
  };
}
