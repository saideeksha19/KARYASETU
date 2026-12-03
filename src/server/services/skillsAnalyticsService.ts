import { and, asc, eq, ne } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../../db/schema.ts';
import type { PublicUser } from './authService.ts';
import { ForbiddenError, NotFoundError } from '../utils/errors.ts';

function roundTo(val: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

export interface DepartmentSkillGapItem {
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

function buildDepartmentTargetAnalysis(
  department: { id: number; code: string; name: string },
  nonArchivedEmpIds: number[],
  targets: Array<{
    skillId: number;
    skillName: string;
    category: string;
    targetProficiency: number;
    targetCoveragePct: number;
  }>,
  assignments: Array<{
    employeeId: number;
    skillId: number;
    proficiencyLevel: number;
  }>
): DepartmentSkillGapItem[] {
  const empIdSet = new Set(nonArchivedEmpIds);
  const workforceCount = nonArchivedEmpIds.length;

  return targets.map((target) => {
    const relevant = assignments.filter(
      (a) => a.skillId === target.skillId && empIdSet.has(a.employeeId)
    );
    const employeesWithSkillCount = relevant.length;
    const employeesMeetingTargetCount = relevant.filter(
      (a) => a.proficiencyLevel >= target.targetProficiency
    ).length;

    const averageProficiency =
      employeesWithSkillCount > 0
        ? roundTo(
            relevant.reduce((sum, a) => sum + a.proficiencyLevel, 0) /
              employeesWithSkillCount,
            2
          )
        : 0;

    // Division-by-zero safe coverage calculations:
    // coveragePct = (employees possessing skill / non-archived department headcount) * 100
    // targetMetCoveragePct = (employees >= targetProficiency / non-archived department headcount) * 100
    const coveragePct =
      workforceCount > 0
        ? roundTo((employeesWithSkillCount / workforceCount) * 100, 1)
        : 0;

    const targetMetCoveragePct =
      workforceCount > 0
        ? roundTo((employeesMeetingTargetCount / workforceCount) * 100, 1)
        : 0;

    const proficiencyGap = Math.max(
      0,
      roundTo(target.targetProficiency - averageProficiency, 2)
    );
    const coverageGapPct = Math.max(
      0,
      roundTo(target.targetCoveragePct - targetMetCoveragePct, 1)
    );

    const gapSeverityScore = roundTo(proficiencyGap * 20 + coverageGapPct, 1);

    return {
      departmentId: department.id,
      departmentCode: department.code,
      departmentName: department.name,
      skillId: target.skillId,
      skillName: target.skillName,
      category: target.category,
      departmentWorkforceCount: workforceCount,
      employeesWithSkillCount,
      employeesMeetingTargetCount,
      targetProficiency: target.targetProficiency,
      averageProficiency,
      proficiencyGap,
      targetCoveragePct: target.targetCoveragePct,
      coveragePct,
      targetMetCoveragePct,
      coverageGapPct,
      gapSeverityScore,
      requiresDevelopment: proficiencyGap > 0 || coverageGapPct > 0,
    };
  });
}

export async function getSkillsAnalyticsOverview(
  database: NodePgDatabase<typeof schema>,
  actor: PublicUser
) {
  if (actor.role === 'employee') {
    throw new ForbiddenError(
      'Organisational skills analytics are restricted to managers and administrators.'
    );
  }

  let scopedDeptId: number | null = null;
  if (actor.role === 'manager') {
    if (actor.departmentId === null) {
      throw new ForbiddenError(
        'Manager account has no assigned department scope.'
      );
    }
    scopedDeptId = actor.departmentId;
  }

  const [catalogSkills, depts, nonArchivedEmployees, allTargets, allAssignments] =
    await Promise.all([
      database
        .select()
        .from(schema.skillsCatalog)
        .orderBy(asc(schema.skillsCatalog.name)),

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
              employmentStatus: schema.employees.employmentStatus,
            })
            .from(schema.employees)
            .where(ne(schema.employees.employmentStatus, 'archived')),

      scopedDeptId !== null
        ? database
            .select({
              departmentId: schema.departmentSkillTargets.departmentId,
              skillId: schema.departmentSkillTargets.skillId,
              skillName: schema.skillsCatalog.name,
              category: schema.skillsCatalog.category,
              targetProficiency: schema.departmentSkillTargets.targetProficiency,
              targetCoveragePct: schema.departmentSkillTargets.targetCoveragePct,
            })
            .from(schema.departmentSkillTargets)
            .innerJoin(
              schema.skillsCatalog,
              eq(schema.departmentSkillTargets.skillId, schema.skillsCatalog.id)
            )
            .where(eq(schema.departmentSkillTargets.departmentId, scopedDeptId))
        : database
            .select({
              departmentId: schema.departmentSkillTargets.departmentId,
              skillId: schema.departmentSkillTargets.skillId,
              skillName: schema.skillsCatalog.name,
              category: schema.skillsCatalog.category,
              targetProficiency: schema.departmentSkillTargets.targetProficiency,
              targetCoveragePct: schema.departmentSkillTargets.targetCoveragePct,
            })
            .from(schema.departmentSkillTargets)
            .innerJoin(
              schema.skillsCatalog,
              eq(schema.departmentSkillTargets.skillId, schema.skillsCatalog.id)
            ),

      database
        .select({
          employeeId: schema.employeeSkills.employeeId,
          skillId: schema.employeeSkills.skillId,
          proficiencyLevel: schema.employeeSkills.proficiencyLevel,
          yearsExperience: schema.employeeSkills.yearsExperience,
        })
        .from(schema.employeeSkills),
    ]);

  const empById = new Map(nonArchivedEmployees.map((e) => [e.id, e]));
  const deptById = new Map(depts.map((d) => [d.id, d]));

  // Filter assignments strictly to non-archived employees within scope
  const activeAssignments = allAssignments.filter((a) => empById.has(a.employeeId));
  const workforceCount = nonArchivedEmployees.length;

  // Skill distribution across scoped active workforce
  const skillDistribution = catalogSkills.map((skill) => {
    const matches = activeAssignments.filter((a) => a.skillId === skill.id);
    const employeeCount = matches.length;
    const averageProficiency =
      employeeCount > 0
        ? roundTo(
            matches.reduce((s, m) => s + m.proficiencyLevel, 0) / employeeCount,
            2
          )
        : 0;
    const workforceCoveragePct =
      workforceCount > 0
        ? roundTo((employeeCount / workforceCount) * 100, 1)
        : 0;

    const proficiencyBreakdown = {
      level1: matches.filter((m) => m.proficiencyLevel === 1).length,
      level2: matches.filter((m) => m.proficiencyLevel === 2).length,
      level3: matches.filter((m) => m.proficiencyLevel === 3).length,
      level4: matches.filter((m) => m.proficiencyLevel === 4).length,
      level5: matches.filter((m) => m.proficiencyLevel === 5).length,
    };

    const employees = matches
      .map((m) => {
        const emp = empById.get(m.employeeId)!;
        const dept = deptById.get(emp.departmentId);
        return {
          employeeId: emp.id,
          employeeCode: emp.employeeCode,
          fullName: emp.fullName,
          departmentCode: dept?.code ?? '',
          proficiencyLevel: m.proficiencyLevel,
        };
      })
      .sort((a, b) => b.proficiencyLevel - a.proficiencyLevel);

    return {
      skillId: skill.id,
      skillName: skill.name,
      category: skill.category,
      employeeCount,
      workforceCoveragePct,
      averageProficiency,
      proficiencyBreakdown,
      employees,
    };
  });

  // Department target analysis & coverage
  const allTargetGaps: DepartmentSkillGapItem[] = [];
  const departmentCoverage = depts.map((dept) => {
    const deptEmpIds = nonArchivedEmployees
      .filter((e) => e.departmentId === dept.id)
      .map((e) => e.id);
    const deptTargets = allTargets.filter((t) => t.departmentId === dept.id);
    const gapItems = buildDepartmentTargetAnalysis(
      dept,
      deptEmpIds,
      deptTargets,
      activeAssignments
    );
    allTargetGaps.push(...gapItems);

    const targetsCount = gapItems.length;
    const avgCoveragePct =
      targetsCount > 0
        ? roundTo(
            gapItems.reduce((sum, g) => sum + g.coveragePct, 0) / targetsCount,
            1
          )
        : 0;
    const avgTargetMetCoveragePct =
      targetsCount > 0
        ? roundTo(
            gapItems.reduce((sum, g) => sum + g.targetMetCoveragePct, 0) /
              targetsCount,
            1
          )
        : 0;
    const targetsMetCount = gapItems.filter((g) => !g.requiresDevelopment).length;

    return {
      departmentId: dept.id,
      departmentCode: dept.code,
      departmentName: dept.name,
      activeWorkforceCount: deptEmpIds.length,
      targetsCount,
      targetsMetCount,
      avgCoveragePct,
      avgTargetMetCoveragePct,
    };
  });

  const largestSkillGaps = allTargetGaps
    .filter((g) => g.requiresDevelopment)
    .sort((a, b) => b.gapSeverityScore - a.gapSeverityScore);

  const skillsRequiringDevelopmentMap = new Map<
    number,
    {
      skillId: number;
      skillName: string;
      category: string;
      departmentsWithGapCount: number;
      maxProficiencyGap: number;
      maxCoverageGapPct: number;
    }
  >();

  for (const gap of largestSkillGaps) {
    const existing = skillsRequiringDevelopmentMap.get(gap.skillId);
    if (!existing) {
      skillsRequiringDevelopmentMap.set(gap.skillId, {
        skillId: gap.skillId,
        skillName: gap.skillName,
        category: gap.category,
        departmentsWithGapCount: 1,
        maxProficiencyGap: gap.proficiencyGap,
        maxCoverageGapPct: gap.coverageGapPct,
      });
    } else {
      existing.departmentsWithGapCount += 1;
      existing.maxProficiencyGap = Math.max(
        existing.maxProficiencyGap,
        gap.proficiencyGap
      );
      existing.maxCoverageGapPct = Math.max(
        existing.maxCoverageGapPct,
        gap.coverageGapPct
      );
    }
  }

  const skillsRequiringDevelopment = Array.from(
    skillsRequiringDevelopmentMap.values()
  ).sort((a, b) => b.maxCoverageGapPct - a.maxCoverageGapPct);

  return {
    scope: scopedDeptId !== null ? 'department' : 'organization',
    formulas: {
      coveragePct:
        'nonArchivedEmployeesInDept > 0 ? (employeesWithSkill / nonArchivedEmployeesInDept) * 100 : 0',
      targetMetCoveragePct:
        'nonArchivedEmployeesInDept > 0 ? (employeesMeetingTargetProficiency / nonArchivedEmployeesInDept) * 100 : 0',
      archivedEmployeesExcluded: true,
    },
    summary: {
      totalCatalogSkills: catalogSkills.length,
      activeWorkforceCount: workforceCount,
      totalSkillAssignments: activeAssignments.length,
      departmentsAnalyzed: depts.length,
      skillsRequiringDevelopmentCount: skillsRequiringDevelopment.length,
    },
    skillDistribution,
    departmentCoverage,
    largestSkillGaps,
    skillsRequiringDevelopment,
  };
}

export async function getDepartmentSkillsAnalysis(
  database: NodePgDatabase<typeof schema>,
  departmentId: number,
  actor: PublicUser
) {
  if (actor.role === 'employee') {
    throw new ForbiddenError(
      'Department skill analysis is restricted to managers and administrators.'
    );
  }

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
        'Managers may only view skill analysis for their assigned department.'
      );
    }
  }

  const [deptEmployees, deptTargets, assignments] = await Promise.all([
    database
      .select({
        id: schema.employees.id,
        employeeCode: schema.employees.employeeCode,
        fullName: schema.employees.fullName,
        designation: schema.employees.designation,
        employmentStatus: schema.employees.employmentStatus,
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
        skillId: schema.departmentSkillTargets.skillId,
        skillName: schema.skillsCatalog.name,
        category: schema.skillsCatalog.category,
        targetProficiency: schema.departmentSkillTargets.targetProficiency,
        targetCoveragePct: schema.departmentSkillTargets.targetCoveragePct,
      })
      .from(schema.departmentSkillTargets)
      .innerJoin(
        schema.skillsCatalog,
        eq(schema.departmentSkillTargets.skillId, schema.skillsCatalog.id)
      )
      .where(eq(schema.departmentSkillTargets.departmentId, departmentId))
      .orderBy(asc(schema.skillsCatalog.name)),

    database
      .select({
        employeeId: schema.employeeSkills.employeeId,
        skillId: schema.employeeSkills.skillId,
        skillName: schema.skillsCatalog.name,
        category: schema.skillsCatalog.category,
        proficiencyLevel: schema.employeeSkills.proficiencyLevel,
      })
      .from(schema.employeeSkills)
      .innerJoin(
        schema.skillsCatalog,
        eq(schema.employeeSkills.skillId, schema.skillsCatalog.id)
      )
      .innerJoin(
        schema.employees,
        eq(schema.employeeSkills.employeeId, schema.employees.id)
      )
      .where(
        and(
          eq(schema.employees.departmentId, departmentId),
          ne(schema.employees.employmentStatus, 'archived')
        )
      ),
  ]);

  const deptEmpIds = deptEmployees.map((e) => e.id);
  const targetGaps = buildDepartmentTargetAnalysis(
    department,
    deptEmpIds,
    deptTargets,
    assignments
  ).sort((a, b) => b.gapSeverityScore - a.gapSeverityScore);

  const skillSummaryMap = new Map<
    number,
    {
      skillId: number;
      skillName: string;
      category: string;
      employeeCount: number;
      totalProficiency: number;
      employees: Array<{
        employeeId: number;
        employeeCode: string;
        fullName: string;
        proficiencyLevel: number;
      }>;
    }
  >();

  const empMap = new Map(deptEmployees.map((e) => [e.id, e]));
  for (const row of assignments) {
    const emp = empMap.get(row.employeeId);
    if (!emp) continue;
    const entry = skillSummaryMap.get(row.skillId) ?? {
      skillId: row.skillId,
      skillName: row.skillName,
      category: row.category,
      employeeCount: 0,
      totalProficiency: 0,
      employees: [],
    };
    entry.employeeCount += 1;
    entry.totalProficiency += row.proficiencyLevel;
    entry.employees.push({
      employeeId: emp.id,
      employeeCode: emp.employeeCode,
      fullName: emp.fullName,
      proficiencyLevel: row.proficiencyLevel,
    });
    skillSummaryMap.set(row.skillId, entry);
  }

  const departmentSkillDistribution = Array.from(skillSummaryMap.values())
    .map((entry) => ({
      skillId: entry.skillId,
      skillName: entry.skillName,
      category: entry.category,
      employeeCount: entry.employeeCount,
      coveragePct:
        deptEmpIds.length > 0
          ? roundTo((entry.employeeCount / deptEmpIds.length) * 100, 1)
          : 0,
      averageProficiency:
        entry.employeeCount > 0
          ? roundTo(entry.totalProficiency / entry.employeeCount, 2)
          : 0,
      employees: entry.employees.sort(
        (a, b) => b.proficiencyLevel - a.proficiencyLevel
      ),
    }))
    .sort((a, b) => b.employeeCount - a.employeeCount);

  return {
    department,
    activeWorkforceCount: deptEmpIds.length,
    targetGaps,
    departmentSkillDistribution,
  };
}

export async function getEmployeeSkillGaps(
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
      departmentName: schema.departments.name,
      departmentCode: schema.departments.code,
      employmentStatus: schema.employees.employmentStatus,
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
        'Managers may only view skill gaps for employees in their assigned department.'
      );
    }
  } else if (actor.role === 'employee') {
    if (actor.employeeId === null || actor.employeeId !== employee.id) {
      throw new ForbiddenError(
        'Employees may only view their own skill gaps.'
      );
    }
  }

  const [empSkills, deptTargets, existingGoals] = await Promise.all([
    database
      .select({
        skillId: schema.employeeSkills.skillId,
        proficiencyLevel: schema.employeeSkills.proficiencyLevel,
      })
      .from(schema.employeeSkills)
      .where(eq(schema.employeeSkills.employeeId, employeeId)),

    database
      .select({
        skillId: schema.departmentSkillTargets.skillId,
        skillName: schema.skillsCatalog.name,
        category: schema.skillsCatalog.category,
        targetProficiency: schema.departmentSkillTargets.targetProficiency,
        targetCoveragePct: schema.departmentSkillTargets.targetCoveragePct,
      })
      .from(schema.departmentSkillTargets)
      .innerJoin(
        schema.skillsCatalog,
        eq(schema.departmentSkillTargets.skillId, schema.skillsCatalog.id)
      )
      .where(eq(schema.departmentSkillTargets.departmentId, employee.departmentId))
      .orderBy(asc(schema.skillsCatalog.name)),

    database
      .select({
        id: schema.developmentGoals.id,
        targetSkillId: schema.developmentGoals.targetSkillId,
        status: schema.developmentGoals.status,
      })
      .from(schema.developmentGoals)
      .where(eq(schema.developmentGoals.employeeId, employeeId)),
  ]);

  const empSkillMap = new Map(
    empSkills.map((s) => [s.skillId, s.proficiencyLevel])
  );
  const activeGoalSkills = new Set(
    existingGoals
      .filter((g) => g.targetSkillId !== null && g.status !== 'completed')
      .map((g) => g.targetSkillId!)
  );

  const gaps: Array<{
    skillId: number;
    skillName: string;
    category: string;
    currentProficiency: number;
    targetProficiency: number;
    proficiencyGap: number;
    hasActiveGoal: boolean;
    recommendedGoal: {
      title: string;
      description: string;
      targetSkillId: number;
      reason: string;
    };
  }> = [];

  const metTargets: Array<{
    skillId: number;
    skillName: string;
    category: string;
    currentProficiency: number;
    targetProficiency: number;
  }> = [];

  for (const target of deptTargets) {
    const currentProficiency = empSkillMap.get(target.skillId) ?? 0;
    const gap = Math.max(0, target.targetProficiency - currentProficiency);

    if (gap > 0) {
      gaps.push({
        skillId: target.skillId,
        skillName: target.skillName,
        category: target.category,
        currentProficiency,
        targetProficiency: target.targetProficiency,
        proficiencyGap: gap,
        hasActiveGoal: activeGoalSkills.has(target.skillId),
        recommendedGoal: {
          title: `Build ${target.skillName} Proficiency to Level ${target.targetProficiency}`,
          description: `Structured learning plan to raise ${target.skillName} from level ${currentProficiency} to ${employee.departmentName} target level ${target.targetProficiency}.`,
          targetSkillId: target.skillId,
          reason: `Current ${target.skillName} level (${currentProficiency}) is ${gap} level(s) below the ${employee.departmentName} target (${target.targetProficiency}).`,
        },
      });
    } else {
      metTargets.push({
        skillId: target.skillId,
        skillName: target.skillName,
        category: target.category,
        currentProficiency,
        targetProficiency: target.targetProficiency,
      });
    }
  }

  gaps.sort((a, b) => b.proficiencyGap - a.proficiencyGap);

  return {
    employee,
    gaps,
    metTargets,
  };
}
