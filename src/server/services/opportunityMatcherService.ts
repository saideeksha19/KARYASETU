import { and, asc, desc, eq, inArray, ne, type SQL } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../../db/schema.ts';
import type { PublicUser } from './authService.ts';
import { createGoalInTx } from './growthService.ts';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../utils/errors.ts';
import {
  convertGapToGoalSchema,
  opportunityMatchesQuerySchema,
} from '../validation/opportunities.ts';

const TARGET_WEIGHT_SKILLS = 70;
const TARGET_WEIGHT_INTERESTS = 20;
const TARGET_WEIGHT_WORKLOAD = 10;

const REQUIRED_SKILL_WEIGHT = 2;
const PREFERRED_SKILL_WEIGHT = 1;

function roundTo(val: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

interface OpportunitySkillEntry {
  skillId: number;
  skillName: string;
  category: string;
  minProficiency: number;
  requirementType: 'required' | 'preferred';
}

interface EvaluatedOpportunity {
  id: number;
  title: string;
  opportunityType: 'role' | 'project' | 'mentorship';
  departmentId: number;
  departmentCode: string;
  departmentName: string;
  description: string;
  weeklyHoursRequired: number;
  startDate: string | null;
  status: 'open' | 'filled' | 'closed';
  skills: OpportunitySkillEntry[];
}

interface EvaluatedEmployee {
  id: number;
  employeeCode: string;
  fullName: string;
  departmentId: number;
  departmentCode: string;
  departmentName: string;
  designation: string;
  employmentStatus: 'active' | 'on_leave' | 'archived';
  weeklyCapacityHours: number;
}

function scoreEmployeeOpportunityMatch(
  employee: EvaluatedEmployee,
  opportunity: EvaluatedOpportunity,
  employeeSkillMap: Map<number, { proficiencyLevel: number; yearsExperience: number }>,
  activeAssignedHours: number,
  activeGoalSkillIds: Set<number>
) {
  const matchedSkills: Array<{
    skillId: number;
    skillName: string;
    category: string;
    requirementType: 'required' | 'preferred';
    minProficiency: number;
    employeeProficiency: number;
  }> = [];

  const missingSkills: Array<{
    skillId: number;
    skillName: string;
    category: string;
    requirementType: 'required' | 'preferred';
    minProficiency: number;
    employeeProficiency: 0;
    proficiencyGap: number;
    hasActiveGoal: boolean;
  }> = [];

  const belowRequiredSkills: Array<{
    skillId: number;
    skillName: string;
    category: string;
    requirementType: 'required' | 'preferred';
    minProficiency: number;
    employeeProficiency: number;
    proficiencyGap: number;
    hasActiveGoal: boolean;
  }> = [];

  let totalSkillWeight = 0;
  let earnedSkillWeight = 0;
  let requiredTotal = 0;
  let requiredMatched = 0;
  let preferredTotal = 0;
  let preferredMatched = 0;

  for (const reqSkill of opportunity.skills) {
    const weight =
      reqSkill.requirementType === 'required'
        ? REQUIRED_SKILL_WEIGHT
        : PREFERRED_SKILL_WEIGHT;
    totalSkillWeight += weight;

    if (reqSkill.requirementType === 'required') {
      requiredTotal += 1;
    } else {
      preferredTotal += 1;
    }

    const empSkill = employeeSkillMap.get(reqSkill.skillId);
    const empProf = empSkill?.proficiencyLevel ?? 0;

    if (empProf >= reqSkill.minProficiency) {
      earnedSkillWeight += weight;
      if (reqSkill.requirementType === 'required') {
        requiredMatched += 1;
      } else {
        preferredMatched += 1;
      }
      matchedSkills.push({
        skillId: reqSkill.skillId,
        skillName: reqSkill.skillName,
        category: reqSkill.category,
        requirementType: reqSkill.requirementType,
        minProficiency: reqSkill.minProficiency,
        employeeProficiency: empProf,
      });
    } else if (empProf > 0) {
      const partialRatio = empProf / reqSkill.minProficiency;
      earnedSkillWeight += weight * partialRatio;
      belowRequiredSkills.push({
        skillId: reqSkill.skillId,
        skillName: reqSkill.skillName,
        category: reqSkill.category,
        requirementType: reqSkill.requirementType,
        minProficiency: reqSkill.minProficiency,
        employeeProficiency: empProf,
        proficiencyGap: reqSkill.minProficiency - empProf,
        hasActiveGoal: activeGoalSkillIds.has(reqSkill.skillId),
      });
    } else {
      missingSkills.push({
        skillId: reqSkill.skillId,
        skillName: reqSkill.skillName,
        category: reqSkill.category,
        requirementType: reqSkill.requirementType,
        minProficiency: reqSkill.minProficiency,
        employeeProficiency: 0,
        proficiencyGap: reqSkill.minProficiency,
        hasActiveGoal: activeGoalSkillIds.has(reqSkill.skillId),
      });
    }
  }

  const hasSkillDimension = totalSkillWeight > 0;
  const skillScore = hasSkillDimension
    ? roundTo((earnedSkillWeight / totalSkillWeight) * 100, 1)
    : null;

  // Workload Suitability Dimension (derived strictly from employees.weeklyCapacityHours + non-completed workload_tasks)
  const weeklyCap = employee.weeklyCapacityHours;
  const assignedHrs = roundTo(activeAssignedHours, 1);
  const availableCap = roundTo(Math.max(0, weeklyCap - assignedHrs), 1);
  const requiredHrs = opportunity.weeklyHoursRequired;
  const currentUtilPct =
    weeklyCap > 0 ? roundTo((assignedHrs / weeklyCap) * 100, 1) : 100;
  const projectedUtilPct =
    weeklyCap > 0
      ? roundTo(((assignedHrs + requiredHrs) / weeklyCap) * 100, 1)
      : 100;

  let suitabilityStatus: 'suitable' | 'partial_capacity' | 'overloaded';
  let workloadScore: number;
  if (availableCap >= requiredHrs) {
    suitabilityStatus = 'suitable';
    workloadScore = 100;
  } else if (availableCap > 0) {
    suitabilityStatus = 'partial_capacity';
    workloadScore = roundTo((availableCap / requiredHrs) * 100, 1);
  } else {
    suitabilityStatus = 'overloaded';
    workloadScore = 0;
  }

  // Proportional weight redistribution:
  // Interests (target 20%) is unavailable because the schema does not store structured employee interests.
  // Available weights: Skills (target 70%) + Workload Suitability (target 10%) = 80 -> 87.5% and 12.5%.
  // If an opportunity specifies 0 skills, weight shifts 100% to Workload Suitability.
  const skillsWeightPct = hasSkillDimension
    ? roundTo(
        (TARGET_WEIGHT_SKILLS / (TARGET_WEIGHT_SKILLS + TARGET_WEIGHT_WORKLOAD)) *
          100,
        1
      )
    : 0;
  const workloadWeightPct = hasSkillDimension
    ? roundTo(
        (TARGET_WEIGHT_WORKLOAD /
          (TARGET_WEIGHT_SKILLS + TARGET_WEIGHT_WORKLOAD)) *
          100,
        1
      )
    : 100;

  const matchScore = hasSkillDimension
    ? roundTo(
        (skillScore! * skillsWeightPct + workloadScore * workloadWeightPct) /
          100,
        1
      )
    : workloadScore;

  const employeeSkillGaps = [...belowRequiredSkills, ...missingSkills]
    .map((gap) => ({
      skillId: gap.skillId,
      skillName: gap.skillName,
      category: gap.category,
      requirementType: gap.requirementType,
      currentProficiency: gap.employeeProficiency,
      requiredProficiency: gap.minProficiency,
      proficiencyGap: gap.proficiencyGap,
      gapStatus:
        gap.employeeProficiency === 0
          ? ('missing' as const)
          : ('below_required' as const),
      hasActiveGoal: gap.hasActiveGoal,
    }))
    .sort((a, b) => {
      if (a.requirementType !== b.requirementType) {
        return a.requirementType === 'required' ? -1 : 1;
      }
      return b.proficiencyGap - a.proficiencyGap;
    });

  // Build deterministic human-readable explanation strictly from real database values
  const explanationParts: string[] = [];
  if (hasSkillDimension) {
    if (requiredTotal > 0) {
      explanationParts.push(
        `Meets ${requiredMatched} of ${requiredTotal} required skills`
      );
    }
    if (preferredTotal > 0) {
      explanationParts.push(
        `meets ${preferredMatched} of ${preferredTotal} preferred skills`
      );
    }
    if (matchedSkills.length > 0) {
      const matchedList = matchedSkills
        .map((m) => `${m.skillName} (${m.employeeProficiency}/${m.minProficiency})`)
        .join(', ');
      explanationParts.push(`matched: ${matchedList}`);
    }
    if (belowRequiredSkills.length > 0) {
      const belowList = belowRequiredSkills
        .map(
          (b) =>
            `${b.skillName} (${b.employeeProficiency}/${b.minProficiency} ${b.requirementType})`
        )
        .join(', ');
      explanationParts.push(`below target: ${belowList}`);
    }
    if (missingSkills.length > 0) {
      const missingList = missingSkills
        .map((m) => `${m.skillName} (0/${m.minProficiency} ${m.requirementType})`)
        .join(', ');
      explanationParts.push(`missing: ${missingList}`);
    }
  } else {
    explanationParts.push(
      'Opportunity lists no specific skill requirements; scored on workload capacity suitability'
    );
  }

  explanationParts.push(
    `workload suitability is ${suitabilityStatus.replace('_', ' ')} (${availableCap}h available of ${weeklyCap}h weekly capacity for a ${requiredHrs}h/week commitment; projected utilization ${projectedUtilPct}%)`
  );

  if (employee.employmentStatus === 'on_leave') {
    explanationParts.push('note: employee is currently on_leave');
  }

  const recommendations: string[] = [];
  for (const gap of employeeSkillGaps) {
    if (gap.hasActiveGoal) {
      recommendations.push(
        `Continue active development goal for ${gap.skillName} (current ${gap.currentProficiency}/${gap.requiredProficiency} ${gap.requirementType}).`
      );
    } else {
      recommendations.push(
        `Create a development goal for ${gap.skillName} to close the ${gap.proficiencyGap}-level ${gap.gapStatus === 'missing' ? 'missing skill' : 'proficiency'} gap (${gap.currentProficiency}/${gap.requiredProficiency} ${gap.requirementType}).`
      );
    }
  }

  if (suitabilityStatus === 'partial_capacity') {
    const excessHrs = roundTo(requiredHrs - availableCap, 1);
    recommendations.push(
      `Rebalance ${excessHrs}h of active tasks before committing ${requiredHrs}h/week (current utilization ${currentUtilPct}%, projected ${projectedUtilPct}%).`
    );
  } else if (suitabilityStatus === 'overloaded') {
    recommendations.push(
      `Employee is currently at ${currentUtilPct}% utilization (${assignedHrs}h/${weeklyCap}h); defer or rebalance tasks before adding this ${requiredHrs}h/week opportunity.`
    );
  }

  if (recommendations.length === 0) {
    recommendations.push(
      'Strong fit across all required skills and available weekly capacity.'
    );
  }

  const requiredMatchRatio =
    requiredTotal > 0 ? requiredMatched / requiredTotal : 1;

  return {
    employee: {
      id: employee.id,
      employeeCode: employee.employeeCode,
      fullName: employee.fullName,
      departmentId: employee.departmentId,
      departmentCode: employee.departmentCode,
      departmentName: employee.departmentName,
      designation: employee.designation,
      employmentStatus: employee.employmentStatus,
    },
    opportunity: {
      id: opportunity.id,
      title: opportunity.title,
      opportunityType: opportunity.opportunityType,
      departmentId: opportunity.departmentId,
      departmentCode: opportunity.departmentCode,
      departmentName: opportunity.departmentName,
      weeklyHoursRequired: opportunity.weeklyHoursRequired,
      startDate: opportunity.startDate,
      status: opportunity.status,
    },
    matchScore,
    dimensionBreakdown: {
      skills: {
        available: hasSkillDimension,
        targetWeightPct: TARGET_WEIGHT_SKILLS,
        effectiveWeightPct: skillsWeightPct,
        score: skillScore,
      },
      interests: {
        available: false,
        targetWeightPct: TARGET_WEIGHT_INTERESTS,
        effectiveWeightPct: 0,
        score: null,
        reason:
          'Structured employee interests are not stored in the database schema; target weight (20%) is redistributed proportionally across available dimensions.',
      },
      workloadSuitability: {
        available: true,
        targetWeightPct: TARGET_WEIGHT_WORKLOAD,
        effectiveWeightPct: workloadWeightPct,
        score: workloadScore,
      },
    },
    matchedSkills,
    missingSkills,
    belowRequiredSkills,
    employeeSkillGaps,
    workloadSuitability: {
      status: suitabilityStatus,
      score: workloadScore,
      weeklyCapacityHours: weeklyCap,
      activeAssignedHours: assignedHrs,
      availableCapacityHours: availableCap,
      opportunityWeeklyHoursRequired: requiredHrs,
      currentUtilizationPct: currentUtilPct,
      projectedUtilizationPct: projectedUtilPct,
    },
    explanation: `${explanationParts.join('; ')}.`,
    recommendations,
    _sortMeta: {
      requiredMatchRatio,
      workloadScore,
      opportunityId: opportunity.id,
      employeeId: employee.id,
    },
  };
}

export async function getOpportunityMatches(
  database: NodePgDatabase<typeof schema>,
  rawQuery: unknown,
  actor: PublicUser
) {
  const query = opportunityMatchesQuerySchema.parse(rawQuery);

  // Strict RBAC & IDOR checks
  if (actor.role === 'employee') {
    if (actor.employeeId === null) {
      return {
        scope: 'self',
        scoringFormula: buildFormulaDescription(),
        items: [],
        pagination: {
          page: query.page,
          pageSize: query.pageSize,
          totalItems: 0,
          totalPages: 0,
          hasNextPage: false,
          hasPrevPage: false,
        },
      };
    }
    if (
      query.employeeId !== undefined &&
      query.employeeId !== actor.employeeId
    ) {
      throw new ForbiddenError(
        'Employees may only view their own opportunity matches.'
      );
    }
    if (
      query.departmentId !== undefined &&
      actor.departmentId !== null &&
      query.departmentId !== actor.departmentId
    ) {
      throw new ForbiddenError(
        'Employees may not view opportunity matches for other departments.'
      );
    }
  } else if (actor.role === 'manager') {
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
        'Managers may only view opportunity matches within their assigned department.'
      );
    }
  }

  // Validate explicit employeeId target (not found / cross-dept / archived)
  const targetEmployeeId =
    actor.role === 'employee' ? actor.employeeId! : query.employeeId;

  if (targetEmployeeId !== undefined) {
    const [targetEmp] = await database
      .select({
        id: schema.employees.id,
        departmentId: schema.employees.departmentId,
        employmentStatus: schema.employees.employmentStatus,
      })
      .from(schema.employees)
      .where(eq(schema.employees.id, targetEmployeeId))
      .limit(1);

    if (!targetEmp) {
      throw new NotFoundError('Employee record not found.');
    }
    if (
      actor.role === 'manager' &&
      targetEmp.departmentId !== actor.departmentId
    ) {
      throw new ForbiddenError(
        'Managers may only view opportunity matches for employees in their assigned department.'
      );
    }
    if (targetEmp.employmentStatus === 'archived') {
      throw new ConflictError(
        'Archived employees cannot receive opportunity matches.'
      );
    }
  }

  // Validate explicit opportunityId target (not found / unavailable)
  if (query.opportunityId !== undefined) {
    const [targetOpp] = await database
      .select({
        id: schema.internalOpportunities.id,
        status: schema.internalOpportunities.status,
        departmentId: schema.internalOpportunities.departmentId,
      })
      .from(schema.internalOpportunities)
      .where(eq(schema.internalOpportunities.id, query.opportunityId))
      .limit(1);

    if (!targetOpp) {
      throw new NotFoundError('Internal opportunity not found.');
    }
    if (targetOpp.status !== 'open') {
      if (
        actor.role === 'employee' ||
        (actor.role === 'manager' && targetOpp.departmentId !== actor.departmentId)
      ) {
        throw new ForbiddenError(
          'You do not have permission to match against this closed or filled opportunity.'
        );
      }
      throw new ConflictError(
        'Cannot compute opportunity matches for a filled or closed opportunity.'
      );
    }
  }

  // Build employee scope query (strictly excluding archived employees)
  const empConditions: SQL[] = [
    ne(schema.employees.employmentStatus, 'archived'),
  ];
  if (targetEmployeeId !== undefined) {
    empConditions.push(eq(schema.employees.id, targetEmployeeId));
  } else if (actor.role === 'manager') {
    empConditions.push(eq(schema.employees.departmentId, actor.departmentId!));
  } else if (query.departmentId !== undefined) {
    empConditions.push(eq(schema.employees.departmentId, query.departmentId));
  }

  // Build open opportunities query (strictly excluding filled/closed)
  const oppConditions: SQL[] = [
    eq(schema.internalOpportunities.status, 'open'),
  ];
  if (query.opportunityId !== undefined) {
    oppConditions.push(eq(schema.internalOpportunities.id, query.opportunityId));
  }
  if (query.opportunityType !== undefined) {
    oppConditions.push(
      eq(schema.internalOpportunities.opportunityType, query.opportunityType)
    );
  }

  const [employeesList, oppRows] = await Promise.all([
    database
      .select({
        id: schema.employees.id,
        employeeCode: schema.employees.employeeCode,
        fullName: schema.employees.fullName,
        departmentId: schema.employees.departmentId,
        departmentCode: schema.departments.code,
        departmentName: schema.departments.name,
        designation: schema.employees.designation,
        employmentStatus: schema.employees.employmentStatus,
        weeklyCapacityHours: schema.employees.weeklyCapacityHours,
      })
      .from(schema.employees)
      .innerJoin(
        schema.departments,
        eq(schema.employees.departmentId, schema.departments.id)
      )
      .where(and(...empConditions))
      .orderBy(asc(schema.employees.id)),

    database
      .select({
        id: schema.internalOpportunities.id,
        title: schema.internalOpportunities.title,
        opportunityType: schema.internalOpportunities.opportunityType,
        departmentId: schema.internalOpportunities.departmentId,
        departmentCode: schema.departments.code,
        departmentName: schema.departments.name,
        description: schema.internalOpportunities.description,
        weeklyHoursRequired: schema.internalOpportunities.weeklyHoursRequired,
        startDate: schema.internalOpportunities.startDate,
        status: schema.internalOpportunities.status,
      })
      .from(schema.internalOpportunities)
      .innerJoin(
        schema.departments,
        eq(schema.internalOpportunities.departmentId, schema.departments.id)
      )
      .where(and(...oppConditions))
      .orderBy(asc(schema.internalOpportunities.id)),
  ]);

  if (employeesList.length === 0 || oppRows.length === 0) {
    return {
      scope:
        actor.role === 'employee'
          ? 'self'
          : actor.role === 'manager'
            ? 'department'
            : 'organization',
      scoringFormula: buildFormulaDescription(),
      items: [],
      pagination: {
        page: query.page,
        pageSize: query.pageSize,
        totalItems: 0,
        totalPages: 0,
        hasNextPage: false,
        hasPrevPage: false,
      },
    };
  }

  const empIds = employeesList.map((e) => e.id);
  const oppIds = oppRows.map((o) => o.id);

  // Note: Strictly NO queries on workload_checkins or workload_followups.
  const [oppSkillRows, empSkillRows, activeTaskRows, activeGoalRows] =
    await Promise.all([
      database
        .select({
          opportunityId: schema.opportunitySkills.opportunityId,
          skillId: schema.opportunitySkills.skillId,
          skillName: schema.skillsCatalog.name,
          category: schema.skillsCatalog.category,
          minProficiency: schema.opportunitySkills.minProficiency,
          requirementType: schema.opportunitySkills.requirementType,
        })
        .from(schema.opportunitySkills)
        .innerJoin(
          schema.skillsCatalog,
          eq(schema.opportunitySkills.skillId, schema.skillsCatalog.id)
        )
        .where(inArray(schema.opportunitySkills.opportunityId, oppIds))
        .orderBy(
          asc(schema.opportunitySkills.requirementType),
          desc(schema.opportunitySkills.minProficiency),
          asc(schema.skillsCatalog.name)
        ),

      database
        .select({
          employeeId: schema.employeeSkills.employeeId,
          skillId: schema.employeeSkills.skillId,
          proficiencyLevel: schema.employeeSkills.proficiencyLevel,
          yearsExperience: schema.employeeSkills.yearsExperience,
        })
        .from(schema.employeeSkills)
        .where(inArray(schema.employeeSkills.employeeId, empIds)),

      database
        .select({
          employeeId: schema.workloadTasks.employeeId,
          estimatedHours: schema.workloadTasks.estimatedHours,
        })
        .from(schema.workloadTasks)
        .where(
          and(
            inArray(schema.workloadTasks.employeeId, empIds),
            ne(schema.workloadTasks.status, 'completed')
          )
        ),

      database
        .select({
          employeeId: schema.developmentGoals.employeeId,
          targetSkillId: schema.developmentGoals.targetSkillId,
        })
        .from(schema.developmentGoals)
        .where(
          and(
            inArray(schema.developmentGoals.employeeId, empIds),
            ne(schema.developmentGoals.status, 'completed')
          )
        ),
    ]);

  const oppSkillsMap = new Map<number, OpportunitySkillEntry[]>();
  for (const row of oppSkillRows) {
    const list = oppSkillsMap.get(row.opportunityId) ?? [];
    list.push({
      skillId: row.skillId,
      skillName: row.skillName,
      category: row.category,
      minProficiency: row.minProficiency,
      requirementType: row.requirementType,
    });
    oppSkillsMap.set(row.opportunityId, list);
  }

  const empSkillsByEmp = new Map<
    number,
    Map<number, { proficiencyLevel: number; yearsExperience: number }>
  >();
  for (const row of empSkillRows) {
    let map = empSkillsByEmp.get(row.employeeId);
    if (!map) {
      map = new Map();
      empSkillsByEmp.set(row.employeeId, map);
    }
    map.set(row.skillId, {
      proficiencyLevel: row.proficiencyLevel,
      yearsExperience: Number(row.yearsExperience),
    });
  }

  const activeHoursByEmp = new Map<number, number>();
  for (const task of activeTaskRows) {
    activeHoursByEmp.set(
      task.employeeId,
      (activeHoursByEmp.get(task.employeeId) ?? 0) + Number(task.estimatedHours)
    );
  }

  const activeGoalsByEmp = new Map<number, Set<number>>();
  for (const goal of activeGoalRows) {
    if (goal.targetSkillId === null) continue;
    let set = activeGoalsByEmp.get(goal.employeeId);
    if (!set) {
      set = new Set();
      activeGoalsByEmp.set(goal.employeeId, set);
    }
    set.add(goal.targetSkillId);
  }

  const opportunities: EvaluatedOpportunity[] = oppRows.map((o) => ({
    ...o,
    skills: oppSkillsMap.get(o.id) ?? [],
  }));

  const allMatches = [];
  for (const emp of employeesList) {
    const skillMap = empSkillsByEmp.get(emp.id) ?? new Map();
    const activeHours = activeHoursByEmp.get(emp.id) ?? 0;
    const activeGoalSet = activeGoalsByEmp.get(emp.id) ?? new Set<number>();

    for (const opp of opportunities) {
      const scored = scoreEmployeeOpportunityMatch(
        emp,
        opp,
        skillMap,
        activeHours,
        activeGoalSet
      );
      if (query.minScore !== undefined && scored.matchScore < query.minScore) {
        continue;
      }
      allMatches.push(scored);
    }
  }

  allMatches.sort((a, b) => {
    if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
    if (b._sortMeta.requiredMatchRatio !== a._sortMeta.requiredMatchRatio) {
      return b._sortMeta.requiredMatchRatio - a._sortMeta.requiredMatchRatio;
    }
    if (b._sortMeta.workloadScore !== a._sortMeta.workloadScore) {
      return b._sortMeta.workloadScore - a._sortMeta.workloadScore;
    }
    if (a._sortMeta.opportunityId !== b._sortMeta.opportunityId) {
      return a._sortMeta.opportunityId - b._sortMeta.opportunityId;
    }
    return a._sortMeta.employeeId - b._sortMeta.employeeId;
  });

  const totalItems = allMatches.length;
  const totalPages =
    totalItems === 0 ? 0 : Math.ceil(totalItems / query.pageSize);
  const offset = (query.page - 1) * query.pageSize;
  const pagedItems = allMatches
    .slice(offset, offset + query.pageSize)
    .map(({ _sortMeta: _discard, ...item }) => item);

  return {
    scope:
      actor.role === 'employee'
        ? 'self'
        : actor.role === 'manager'
          ? 'department'
          : 'organization',
    scoringFormula: buildFormulaDescription(),
    items: pagedItems,
    pagination: {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages,
      hasNextPage: query.page < totalPages,
      hasPrevPage: query.page > 1 && totalPages > 0,
    },
  };
}

function buildFormulaDescription() {
  return {
    method: 'deterministic_rule_based',
    targetWeightsPct: {
      skills: TARGET_WEIGHT_SKILLS,
      interests: TARGET_WEIGHT_INTERESTS,
      workloadSuitability: TARGET_WEIGHT_WORKLOAD,
    },
    effectiveWeightsPct: {
      skills: 87.5,
      interests: 0,
      workloadSuitability: 12.5,
      fallbackNoSkillRequirements: {
        skills: 0,
        workloadSuitability: 100,
      },
    },
    redistributionNote:
      'Employee interests (20% target) are unavailable in the current schema and are redistributed proportionally across Skills (70/80 = 87.5%) and Workload Suitability (10/80 = 12.5%).',
    skillRequirementWeights: {
      required: REQUIRED_SKILL_WEIGHT,
      preferred: PREFERRED_SKILL_WEIGHT,
    },
    workloadDataSource:
      'Derived strictly from employees.weekly_capacity_hours and non-completed workload_tasks.estimated_hours; private workload check-ins are never read.',
    exclusions: ['archived_employees', 'filled_or_closed_opportunities'],
  };
}

export async function convertOpportunityGapToGoal(
  database: NodePgDatabase<typeof schema>,
  opportunityId: number,
  rawInput: unknown,
  actor: PublicUser
) {
  const input = convertGapToGoalSchema.parse(rawInput);

  const resolvedEmployeeId =
    actor.role === 'employee'
      ? input.employeeId !== undefined && input.employeeId !== actor.employeeId
        ? (() => {
            throw new ForbiddenError(
              'Employees may only create development goals from skill gaps for themselves.'
            );
          })()
        : actor.employeeId
      : input.employeeId;

  if (!resolvedEmployeeId) {
    throw new ForbiddenError(
      actor.role === 'employee'
        ? 'Employee account has no linked employee profile.'
        : 'A valid employeeId is required to convert a skill gap into a growth goal.'
    );
  }

  return database.transaction(async (tx) => {
    const [employee] = await tx
      .select({
        id: schema.employees.id,
        departmentId: schema.employees.departmentId,
        employmentStatus: schema.employees.employmentStatus,
      })
      .from(schema.employees)
      .where(eq(schema.employees.id, resolvedEmployeeId))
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
          'Managers may only convert skill gaps for employees within their assigned department.'
        );
      }
    }

    if (employee.employmentStatus === 'archived') {
      throw new ConflictError(
        'Cannot create development goals for an archived employee.'
      );
    }

    const [opportunity] = await tx
      .select({
        id: schema.internalOpportunities.id,
        title: schema.internalOpportunities.title,
        status: schema.internalOpportunities.status,
      })
      .from(schema.internalOpportunities)
      .where(eq(schema.internalOpportunities.id, opportunityId))
      .limit(1);

    if (!opportunity) {
      throw new NotFoundError('Internal opportunity not found.');
    }

    if (opportunity.status !== 'open') {
      throw new ConflictError(
        'Cannot convert skill gaps from a filled or closed internal opportunity.'
      );
    }

    const [oppSkill] = await tx
      .select({
        id: schema.opportunitySkills.id,
        skillId: schema.opportunitySkills.skillId,
        minProficiency: schema.opportunitySkills.minProficiency,
        requirementType: schema.opportunitySkills.requirementType,
        skillName: schema.skillsCatalog.name,
      })
      .from(schema.opportunitySkills)
      .innerJoin(
        schema.skillsCatalog,
        eq(schema.opportunitySkills.skillId, schema.skillsCatalog.id)
      )
      .where(
        and(
          eq(schema.opportunitySkills.opportunityId, opportunityId),
          eq(schema.opportunitySkills.skillId, input.skillId)
        )
      )
      .limit(1);

    if (!oppSkill) {
      throw new NotFoundError(
        'The specified skill is not listed as a requirement for this internal opportunity.'
      );
    }

    const [empSkill] = await tx
      .select({ proficiencyLevel: schema.employeeSkills.proficiencyLevel })
      .from(schema.employeeSkills)
      .where(
        and(
          eq(schema.employeeSkills.employeeId, employee.id),
          eq(schema.employeeSkills.skillId, input.skillId)
        )
      )
      .limit(1);

    const currentProficiency = empSkill?.proficiencyLevel ?? 0;
    if (currentProficiency >= oppSkill.minProficiency) {
      throw new ConflictError(
        `Employee already meets or exceeds the ${oppSkill.requirementType} proficiency (${currentProficiency}/${oppSkill.minProficiency}) for ${oppSkill.skillName}.`
      );
    }

    // Prevent duplicate active goals for the same employee and skill (lock rows inside tx)
    const activeDuplicates = await tx
      .select({
        id: schema.developmentGoals.id,
        status: schema.developmentGoals.status,
      })
      .from(schema.developmentGoals)
      .where(
        and(
          eq(schema.developmentGoals.employeeId, employee.id),
          eq(schema.developmentGoals.targetSkillId, input.skillId),
          ne(schema.developmentGoals.status, 'completed')
        )
      )
      .for('update');

    if (activeDuplicates.length > 0) {
      throw new ConflictError(
        `An active development goal already exists for ${oppSkill.skillName}.`
      );
    }

    const defaultTitle = `Build ${oppSkill.skillName} to Level ${oppSkill.minProficiency} for ${opportunity.title}`;
    const trimmedTitle =
      defaultTitle.length > 160
        ? `${defaultTitle.slice(0, 157)}...`
        : defaultTitle;

    const defaultDescription = `Close ${oppSkill.requirementType} skill gap in ${oppSkill.skillName} (current level ${currentProficiency} vs required level ${oppSkill.minProficiency}) identified for internal opportunity "${opportunity.title}".`;

    return createGoalInTx(
      tx,
      {
        employeeId: employee.id,
        targetSkillId: input.skillId,
        sourceOpportunityId: opportunity.id,
        title: input.title ?? trimmedTitle,
        description: input.description ?? defaultDescription,
        dueDate: input.dueDate ?? null,
        fromSkillGap: true,
        ...(input.milestones ? { milestones: input.milestones } : {}),
      },
      actor
    );
  });
}
