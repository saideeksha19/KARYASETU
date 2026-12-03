import {
  and,
  asc,
  desc,
  eq,
  inArray,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { DbTransaction } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import type { PublicUser } from './authService.ts';
import { appendAuditLog } from '../utils/audit.ts';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../utils/errors.ts';
import {
  createGoalSchema,
  createMilestoneInputSchema,
  listGoalsQuerySchema,
  updateGoalSchema,
  updateMilestoneSchema,
} from '../validation/growth.ts';

type GoalStatus = (typeof schema.goalStatusEnum.enumValues)[number];

function assertGoalReadPermission(
  actor: PublicUser,
  employee: { id: number; departmentId: number }
): void {
  if (actor.role === 'admin') return;
  if (actor.role === 'manager') {
    if (
      actor.departmentId === null ||
      actor.departmentId !== employee.departmentId
    ) {
      throw new ForbiddenError(
        'Managers may only access development goals within their assigned department.'
      );
    }
    return;
  }
  if (actor.employeeId === null || actor.employeeId !== employee.id) {
    throw new ForbiddenError(
      'Employees may only access their own development goals.'
    );
  }
}

function assertGoalWritePermission(
  actor: PublicUser,
  employee: { id: number; departmentId: number }
): void {
  if (actor.role === 'admin') return;
  if (actor.role === 'manager') {
    if (
      actor.departmentId === null ||
      actor.departmentId !== employee.departmentId
    ) {
      throw new ForbiddenError(
        'Managers may only manage development goals within their assigned department.'
      );
    }
    return;
  }
  if (actor.employeeId === null || actor.employeeId !== employee.id) {
    throw new ForbiddenError(
      'Employees may only manage their own development goals.'
    );
  }
}

async function recalculateGoalProgress(
  tx: DbTransaction,
  goalId: number,
  currentStatus: GoalStatus
): Promise<{ progressPct: number; status: GoalStatus }> {
  const milestones = await tx
    .select({
      id: schema.learningMilestones.id,
      isCompleted: schema.learningMilestones.isCompleted,
    })
    .from(schema.learningMilestones)
    .where(eq(schema.learningMilestones.goalId, goalId));

  const total = milestones.length;
  if (total === 0) {
    // Goal has no milestones: keep status if paused/completed/in_progress, ensure progress matches
    const progressPct = currentStatus === 'completed' ? 100 : 0;
    await tx
      .update(schema.developmentGoals)
      .set({ progressPct, updatedAt: new Date() })
      .where(eq(schema.developmentGoals.id, goalId));
    return { progressPct, status: currentStatus };
  }

  const completedCount = milestones.filter((m) => m.isCompleted).length;
  const progressPct = Math.round((completedCount / total) * 100);

  let nextStatus: GoalStatus = currentStatus;
  if (completedCount === total) {
    nextStatus = 'completed';
  } else if (completedCount > 0) {
    nextStatus = currentStatus === 'paused' ? 'paused' : 'in_progress';
  } else {
    // 0 completed milestones
    if (currentStatus === 'completed') {
      nextStatus = 'not_started';
    } else if (currentStatus === 'paused') {
      nextStatus = 'paused';
    } else if (currentStatus === 'in_progress') {
      nextStatus = 'not_started';
    }
  }

  await tx
    .update(schema.developmentGoals)
    .set({
      progressPct,
      status: nextStatus,
      updatedAt: new Date(),
    })
    .where(eq(schema.developmentGoals.id, goalId));

  return { progressPct, status: nextStatus };
}

function validateGoalStatusTransition(
  currentStatus: GoalStatus,
  requestedStatus: GoalStatus,
  milestoneStats: { total: number; completed: number }
): number {
  if (currentStatus === requestedStatus) {
    return milestoneStats.total > 0
      ? Math.round((milestoneStats.completed / milestoneStats.total) * 100)
      : requestedStatus === 'completed'
        ? 100
        : 0;
  }

  // Disallow jumping directly from completed back to not_started
  if (currentStatus === 'completed' && requestedStatus === 'not_started') {
    throw new BadRequestError(
      'Completed goals cannot transition directly to not_started. Reopen to in_progress or update milestones.'
    );
  }

  if (milestoneStats.total > 0) {
    if (
      requestedStatus === 'completed' &&
      milestoneStats.completed < milestoneStats.total
    ) {
      throw new BadRequestError(
        'Cannot mark goal as completed while learning milestones remain incomplete.'
      );
    }
    if (requestedStatus === 'not_started' && milestoneStats.completed > 0) {
      throw new BadRequestError(
        'Cannot set goal status to not_started while one or more milestones are completed.'
      );
    }
    if (
      currentStatus === 'completed' &&
      (requestedStatus === 'in_progress' || requestedStatus === 'paused') &&
      milestoneStats.completed === milestoneStats.total
    ) {
      throw new BadRequestError(
        'All milestones are completed. Add a new milestone or mark a milestone incomplete before reopening or pausing this goal.'
      );
    }
    return Math.round((milestoneStats.completed / milestoneStats.total) * 100);
  }

  // Goal with 0 milestones
  if (requestedStatus === 'completed') return 100;
  if (requestedStatus === 'not_started') return 0;
  return 0;
}

export async function listGoals(
  database: NodePgDatabase<typeof schema>,
  rawQuery: unknown,
  actor: PublicUser
) {
  const query = listGoalsQuerySchema.parse(rawQuery);
  const conditions: SQL[] = [];

  if (actor.role === 'manager') {
    if (actor.departmentId === null) {
      throw new ForbiddenError(
        'Manager account has no assigned department scope.'
      );
    }
    conditions.push(eq(schema.employees.departmentId, actor.departmentId));
  } else if (actor.role === 'employee') {
    if (actor.employeeId === null) {
      return {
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
        'Employees may only list their own development goals.'
      );
    }
    conditions.push(eq(schema.developmentGoals.employeeId, actor.employeeId));
  }

  if (query.employeeId !== undefined) {
    if (actor.role === 'manager') {
      const [emp] = await database
        .select({ departmentId: schema.employees.departmentId })
        .from(schema.employees)
        .where(eq(schema.employees.id, query.employeeId))
        .limit(1);
      if (emp && emp.departmentId !== actor.departmentId) {
        throw new ForbiddenError(
          'Managers may only filter goals for employees in their assigned department.'
        );
      }
    }
    conditions.push(eq(schema.developmentGoals.employeeId, query.employeeId));
  }

  if (query.status) {
    conditions.push(eq(schema.developmentGoals.status, query.status));
  }
  if (query.targetSkillId !== undefined) {
    conditions.push(
      eq(schema.developmentGoals.targetSkillId, query.targetSkillId)
    );
  }
  if (query.sourceOpportunityId !== undefined) {
    conditions.push(
      eq(
        schema.developmentGoals.sourceOpportunityId,
        query.sourceOpportunityId
      )
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [{ totalItems }] = await database
    .select({ totalItems: sql<number>`count(*)::int` })
    .from(schema.developmentGoals)
    .innerJoin(
      schema.employees,
      eq(schema.developmentGoals.employeeId, schema.employees.id)
    )
    .where(whereClause);

  const offset = (query.page - 1) * query.pageSize;
  const rows = await database
    .select({
      id: schema.developmentGoals.id,
      employeeId: schema.developmentGoals.employeeId,
      employeeCode: schema.employees.employeeCode,
      employeeName: schema.employees.fullName,
      departmentId: schema.employees.departmentId,
      targetSkillId: schema.developmentGoals.targetSkillId,
      targetSkillName: schema.skillsCatalog.name,
      sourceOpportunityId: schema.developmentGoals.sourceOpportunityId,
      sourceOpportunityTitle: schema.internalOpportunities.title,
      title: schema.developmentGoals.title,
      description: schema.developmentGoals.description,
      status: schema.developmentGoals.status,
      progressPct: schema.developmentGoals.progressPct,
      dueDate: schema.developmentGoals.dueDate,
      createdAt: schema.developmentGoals.createdAt,
      updatedAt: schema.developmentGoals.updatedAt,
    })
    .from(schema.developmentGoals)
    .innerJoin(
      schema.employees,
      eq(schema.developmentGoals.employeeId, schema.employees.id)
    )
    .leftJoin(
      schema.skillsCatalog,
      eq(schema.developmentGoals.targetSkillId, schema.skillsCatalog.id)
    )
    .leftJoin(
      schema.internalOpportunities,
      eq(
        schema.developmentGoals.sourceOpportunityId,
        schema.internalOpportunities.id
      )
    )
    .where(whereClause)
    .orderBy(desc(schema.developmentGoals.updatedAt), asc(schema.developmentGoals.id))
    .limit(query.pageSize)
    .offset(offset);

  let milestonesByGoal = new Map<
    number,
    Array<typeof schema.learningMilestones.$inferSelect>
  >();
  if (rows.length > 0) {
    const goalIds = rows.map((r) => r.id);
    const milestones = await database
      .select()
      .from(schema.learningMilestones)
      .where(inArray(schema.learningMilestones.goalId, goalIds))
      .orderBy(asc(schema.learningMilestones.sortOrder), asc(schema.learningMilestones.id));

    for (const ms of milestones) {
      const list = milestonesByGoal.get(ms.goalId) ?? [];
      list.push(ms);
      milestonesByGoal.set(ms.goalId, list);
    }
  }

  const items = rows.map((r) => ({
    ...r,
    milestones: milestonesByGoal.get(r.id) ?? [],
  }));

  const totalPages =
    totalItems === 0 ? 0 : Math.ceil(totalItems / query.pageSize);

  return {
    items,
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

export async function getGoalById(
  database: NodePgDatabase<typeof schema>,
  goalId: number,
  actor: PublicUser
) {
  const [goal] = await database
    .select({
      id: schema.developmentGoals.id,
      employeeId: schema.developmentGoals.employeeId,
      employeeCode: schema.employees.employeeCode,
      employeeName: schema.employees.fullName,
      departmentId: schema.employees.departmentId,
      targetSkillId: schema.developmentGoals.targetSkillId,
      targetSkillName: schema.skillsCatalog.name,
      sourceOpportunityId: schema.developmentGoals.sourceOpportunityId,
      sourceOpportunityTitle: schema.internalOpportunities.title,
      title: schema.developmentGoals.title,
      description: schema.developmentGoals.description,
      status: schema.developmentGoals.status,
      progressPct: schema.developmentGoals.progressPct,
      dueDate: schema.developmentGoals.dueDate,
      createdAt: schema.developmentGoals.createdAt,
      updatedAt: schema.developmentGoals.updatedAt,
    })
    .from(schema.developmentGoals)
    .innerJoin(
      schema.employees,
      eq(schema.developmentGoals.employeeId, schema.employees.id)
    )
    .leftJoin(
      schema.skillsCatalog,
      eq(schema.developmentGoals.targetSkillId, schema.skillsCatalog.id)
    )
    .leftJoin(
      schema.internalOpportunities,
      eq(
        schema.developmentGoals.sourceOpportunityId,
        schema.internalOpportunities.id
      )
    )
    .where(eq(schema.developmentGoals.id, goalId))
    .limit(1);

  if (!goal) {
    throw new NotFoundError('Development goal not found.');
  }

  assertGoalReadPermission(actor, {
    id: goal.employeeId,
    departmentId: goal.departmentId,
  });

  const milestones = await database
    .select()
    .from(schema.learningMilestones)
    .where(eq(schema.learningMilestones.goalId, goalId))
    .orderBy(asc(schema.learningMilestones.sortOrder), asc(schema.learningMilestones.id));

  return {
    ...goal,
    milestones,
  };
}

export async function createGoalInTx(
  tx: DbTransaction,
  rawInput: unknown,
  actor: PublicUser
) {
  const input = createGoalSchema.parse(rawInput);

  const [employee] = await tx
    .select({
      id: schema.employees.id,
      employeeCode: schema.employees.employeeCode,
      fullName: schema.employees.fullName,
      departmentId: schema.employees.departmentId,
      employmentStatus: schema.employees.employmentStatus,
    })
    .from(schema.employees)
    .where(eq(schema.employees.id, input.employeeId))
    .limit(1);

  if (!employee) {
    throw new NotFoundError('Employee record not found.');
  }

  assertGoalWritePermission(actor, employee);

  if (employee.employmentStatus === 'archived') {
    throw new ConflictError(
      'Cannot create development goals for an archived employee.'
    );
  }

  if (
    actor.role === 'employee' &&
    input.milestones?.some((m) => m.isCompleted)
  ) {
    throw new ForbiddenError(
      'Employees cannot create already-completed milestones.'
    );
  }

  let skillName: string | null = null;
  if (input.targetSkillId !== undefined && input.targetSkillId !== null) {
    const [skill] = await tx
      .select({ id: schema.skillsCatalog.id, name: schema.skillsCatalog.name })
      .from(schema.skillsCatalog)
      .where(eq(schema.skillsCatalog.id, input.targetSkillId))
      .limit(1);
    if (!skill) {
      throw new NotFoundError('Target skill not found in catalogue.');
    }
    skillName = skill.name;
  }

  let opportunityTitle: string | null = null;
  if (
    input.sourceOpportunityId !== undefined &&
    input.sourceOpportunityId !== null
  ) {
    const [opp] = await tx
      .select({
        id: schema.internalOpportunities.id,
        title: schema.internalOpportunities.title,
      })
      .from(schema.internalOpportunities)
      .where(eq(schema.internalOpportunities.id, input.sourceOpportunityId))
      .limit(1);
    if (!opp) {
      throw new NotFoundError('Source internal opportunity not found.');
    }
    opportunityTitle = opp.title;
  }

  // Build real recommendation rationale when created from a skill gap or linked opportunity
  let recommendationReason: string | null = null;
  if (input.targetSkillId) {
    const [target] = await tx
      .select({
        targetProficiency: schema.departmentSkillTargets.targetProficiency,
      })
      .from(schema.departmentSkillTargets)
      .where(
        and(
          eq(
            schema.departmentSkillTargets.departmentId,
            employee.departmentId
          ),
          eq(schema.departmentSkillTargets.skillId, input.targetSkillId)
        )
      )
      .limit(1);

    const [empSkill] = await tx
      .select({ proficiencyLevel: schema.employeeSkills.proficiencyLevel })
      .from(schema.employeeSkills)
      .where(
        and(
          eq(schema.employeeSkills.employeeId, employee.id),
          eq(schema.employeeSkills.skillId, input.targetSkillId)
        )
      )
      .limit(1);

    const currentLevel = empSkill?.proficiencyLevel ?? 0;
    if (target && currentLevel < target.targetProficiency) {
      recommendationReason = `Addresses ${skillName} skill gap (current level ${currentLevel} vs department target ${target.targetProficiency})${opportunityTitle ? ` and aligns with "${opportunityTitle}"` : ''}.`;
    } else if (opportunityTitle) {
      recommendationReason = `Develops ${skillName} readiness for internal opportunity "${opportunityTitle}".`;
    } else if (input.fromSkillGap) {
      recommendationReason = `Targeted capability development for ${skillName}.`;
    }
  } else if (opportunityTitle) {
    recommendationReason = `Aligned with internal opportunity "${opportunityTitle}".`;
  }

  const [createdGoal] = await tx
    .insert(schema.developmentGoals)
    .values({
      employeeId: employee.id,
      targetSkillId: input.targetSkillId ?? null,
      sourceOpportunityId: input.sourceOpportunityId ?? null,
      title: input.title,
      description: input.description,
      status: 'not_started',
      progressPct: 0,
      dueDate: input.dueDate ?? null,
    })
    .returning();

  const createdMilestones: Array<typeof schema.learningMilestones.$inferSelect> = [];
  if (input.milestones && input.milestones.length > 0) {
    for (let i = 0; i < input.milestones.length; i++) {
      const ms = input.milestones[i];
      const [insertedMs] = await tx
        .insert(schema.learningMilestones)
        .values({
          goalId: createdGoal.id,
          title: ms.title,
          notes: ms.notes,
          isCompleted: ms.isCompleted,
          completedAt: ms.isCompleted ? new Date() : null,
          sortOrder: ms.sortOrder ?? i + 1,
        })
        .returning();
      createdMilestones.push(insertedMs);
    }
  }

  const synced = await recalculateGoalProgress(
    tx,
    createdGoal.id,
    createdGoal.status
  );

  await appendAuditLog(tx, {
    actorUserId: actor.id,
    actorEmail: actor.email,
    actorRole: actor.role,
    entityType: 'goal',
    entityId: createdGoal.id,
    entityLabel: `${employee.employeeCode} · ${createdGoal.title}`,
    action: 'create',
    changes: {
      employeeId: employee.id,
      targetSkillId: createdGoal.targetSkillId,
      sourceOpportunityId: createdGoal.sourceOpportunityId,
      status: synced.status,
      progressPct: synced.progressPct,
      milestoneCount: createdMilestones.length,
    },
  });

  return {
    ...createdGoal,
    status: synced.status,
    progressPct: synced.progressPct,
    milestones: createdMilestones,
    recommendationReason,
  };
}

export async function createGoal(
  database: NodePgDatabase<typeof schema>,
  rawInput: unknown,
  actor: PublicUser
) {
  return database.transaction((tx) => createGoalInTx(tx, rawInput, actor));
}

export async function updateGoal(
  database: NodePgDatabase<typeof schema>,
  goalId: number,
  rawInput: unknown,
  actor: PublicUser
) {
  const input = updateGoalSchema.parse(rawInput);

  return database.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.developmentGoals)
      .where(eq(schema.developmentGoals.id, goalId))
      .for('update');

    if (!existing) {
      throw new NotFoundError('Development goal not found.');
    }

    const [employee] = await tx
      .select({
        id: schema.employees.id,
        employeeCode: schema.employees.employeeCode,
        departmentId: schema.employees.departmentId,
        employmentStatus: schema.employees.employmentStatus,
      })
      .from(schema.employees)
      .where(eq(schema.employees.id, existing.employeeId))
      .limit(1);

    if (!employee) {
      throw new NotFoundError('Employee record not found.');
    }

    assertGoalWritePermission(actor, employee);

    if (employee.employmentStatus === 'archived') {
      throw new ConflictError(
        'Cannot update development goals for an archived employee.'
      );
    }

    if (
      actor.role === 'employee' &&
      (input.title !== undefined ||
        input.description !== undefined ||
        input.targetSkillId !== undefined ||
        input.sourceOpportunityId !== undefined ||
        input.dueDate !== undefined)
    ) {
      throw new ForbiddenError(
        'Employees may only update the status of their own development goals; goal metadata is managed by managers or administrators.'
      );
    }

    if (input.targetSkillId !== undefined && input.targetSkillId !== null) {
      const [skill] = await tx
        .select({ id: schema.skillsCatalog.id })
        .from(schema.skillsCatalog)
        .where(eq(schema.skillsCatalog.id, input.targetSkillId))
        .limit(1);
      if (!skill) {
        throw new NotFoundError('Target skill not found in catalogue.');
      }
    }

    if (
      input.sourceOpportunityId !== undefined &&
      input.sourceOpportunityId !== null
    ) {
      const [opp] = await tx
        .select({ id: schema.internalOpportunities.id })
        .from(schema.internalOpportunities)
        .where(eq(schema.internalOpportunities.id, input.sourceOpportunityId))
        .limit(1);
      if (!opp) {
        throw new NotFoundError('Source internal opportunity not found.');
      }
    }

    const milestones = await tx
      .select({ isCompleted: schema.learningMilestones.isCompleted })
      .from(schema.learningMilestones)
      .where(eq(schema.learningMilestones.goalId, goalId));

    const updates: Partial<typeof schema.developmentGoals.$inferInsert> = {
      updatedAt: new Date(),
    };
    const changes: Record<string, { before: unknown; after: unknown }> = {};

    if (input.title !== undefined && input.title !== existing.title) {
      updates.title = input.title;
      changes.title = { before: existing.title, after: input.title };
    }
    if (
      input.description !== undefined &&
      input.description !== existing.description
    ) {
      updates.description = input.description;
      changes.description = {
        before: existing.description,
        after: input.description,
      };
    }
    if (
      input.targetSkillId !== undefined &&
      input.targetSkillId !== existing.targetSkillId
    ) {
      updates.targetSkillId = input.targetSkillId;
      changes.targetSkillId = {
        before: existing.targetSkillId,
        after: input.targetSkillId,
      };
    }
    if (
      input.sourceOpportunityId !== undefined &&
      input.sourceOpportunityId !== existing.sourceOpportunityId
    ) {
      updates.sourceOpportunityId = input.sourceOpportunityId;
      changes.sourceOpportunityId = {
        before: existing.sourceOpportunityId,
        after: input.sourceOpportunityId,
      };
    }
    if (input.dueDate !== undefined && input.dueDate !== existing.dueDate) {
      updates.dueDate = input.dueDate;
      changes.dueDate = { before: existing.dueDate, after: input.dueDate };
    }
    if (input.status !== undefined && input.status !== existing.status) {
      const computedProgress = validateGoalStatusTransition(
        existing.status,
        input.status,
        {
          total: milestones.length,
          completed: milestones.filter((m) => m.isCompleted).length,
        }
      );
      updates.status = input.status;
      updates.progressPct = computedProgress;
      changes.status = { before: existing.status, after: input.status };
    }

    if (Object.keys(changes).length === 0) {
      return existing;
    }

    const [updated] = await tx
      .update(schema.developmentGoals)
      .set(updates)
      .where(eq(schema.developmentGoals.id, goalId))
      .returning();

    await appendAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      entityType: 'goal',
      entityId: updated.id,
      entityLabel: `${employee.employeeCode} · ${updated.title}`,
      action: 'update',
      changes,
    });

    return updated;
  });
}

// ============================================================================
// Learning Milestones
// ============================================================================

export async function listMilestones(
  database: NodePgDatabase<typeof schema>,
  goalId: number,
  actor: PublicUser
) {
  const [goal] = await database
    .select({
      id: schema.developmentGoals.id,
      employeeId: schema.developmentGoals.employeeId,
      departmentId: schema.employees.departmentId,
    })
    .from(schema.developmentGoals)
    .innerJoin(
      schema.employees,
      eq(schema.developmentGoals.employeeId, schema.employees.id)
    )
    .where(eq(schema.developmentGoals.id, goalId))
    .limit(1);

  if (!goal) {
    throw new NotFoundError('Development goal not found.');
  }

  assertGoalReadPermission(actor, {
    id: goal.employeeId,
    departmentId: goal.departmentId,
  });

  return database
    .select()
    .from(schema.learningMilestones)
    .where(eq(schema.learningMilestones.goalId, goalId))
    .orderBy(asc(schema.learningMilestones.sortOrder), asc(schema.learningMilestones.id));
}

export async function createMilestone(
  database: NodePgDatabase<typeof schema>,
  goalId: number,
  rawInput: unknown,
  actor: PublicUser
) {
  const input = createMilestoneInputSchema.parse(rawInput);

  return database.transaction(async (tx) => {
    const [goal] = await tx
      .select()
      .from(schema.developmentGoals)
      .where(eq(schema.developmentGoals.id, goalId))
      .for('update');

    if (!goal) {
      throw new NotFoundError('Development goal not found.');
    }

    const [employee] = await tx
      .select({
        id: schema.employees.id,
        employeeCode: schema.employees.employeeCode,
        departmentId: schema.employees.departmentId,
        employmentStatus: schema.employees.employmentStatus,
      })
      .from(schema.employees)
      .where(eq(schema.employees.id, goal.employeeId))
      .limit(1);

    if (!employee) {
      throw new NotFoundError('Employee record not found.');
    }

    assertGoalWritePermission(actor, employee);

    if (employee.employmentStatus === 'archived') {
      throw new ConflictError(
        'Cannot add learning milestones for an archived employee.'
      );
    }

    if (actor.role === 'employee' && input.isCompleted) {
      throw new ForbiddenError(
        'Employees cannot create already-completed milestones.'
      );
    }

    const [{ nextOrder }] = await tx
      .select({
        nextOrder: sql<number>`coalesce(max(${schema.learningMilestones.sortOrder}), 0)::int + 1`,
      })
      .from(schema.learningMilestones)
      .where(eq(schema.learningMilestones.goalId, goalId));

    const [created] = await tx
      .insert(schema.learningMilestones)
      .values({
        goalId,
        title: input.title,
        notes: input.notes,
        isCompleted: input.isCompleted,
        completedAt: input.isCompleted ? new Date() : null,
        sortOrder: input.sortOrder ?? nextOrder,
      })
      .returning();

    const synced = await recalculateGoalProgress(tx, goalId, goal.status);

    await appendAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      entityType: 'milestone',
      entityId: created.id,
      entityLabel: `${employee.employeeCode} · ${created.title}`,
      action: 'create',
      changes: {
        goalId,
        isCompleted: created.isCompleted,
        goalProgressPct: synced.progressPct,
        goalStatus: synced.status,
      },
    });

    return {
      milestone: created,
      goalProgressPct: synced.progressPct,
      goalStatus: synced.status,
    };
  });
}

export async function updateMilestone(
  database: NodePgDatabase<typeof schema>,
  goalId: number,
  milestoneId: number,
  rawInput: unknown,
  actor: PublicUser
) {
  const input = updateMilestoneSchema.parse(rawInput);

  return database.transaction(async (tx) => {
    const [goal] = await tx
      .select()
      .from(schema.developmentGoals)
      .where(eq(schema.developmentGoals.id, goalId))
      .for('update');

    if (!goal) {
      throw new NotFoundError('Development goal not found.');
    }

    const [employee] = await tx
      .select({
        id: schema.employees.id,
        employeeCode: schema.employees.employeeCode,
        departmentId: schema.employees.departmentId,
        employmentStatus: schema.employees.employmentStatus,
      })
      .from(schema.employees)
      .where(eq(schema.employees.id, goal.employeeId))
      .limit(1);

    if (!employee) {
      throw new NotFoundError('Employee record not found.');
    }

    assertGoalWritePermission(actor, employee);

    if (employee.employmentStatus === 'archived') {
      throw new ConflictError(
        'Cannot update learning milestones for an archived employee.'
      );
    }

    if (
      actor.role === 'employee' &&
      (input.title !== undefined || input.sortOrder !== undefined)
    ) {
      throw new ForbiddenError(
        'Employees may only update milestone completion status and progress notes.'
      );
    }

    const [existing] = await tx
      .select()
      .from(schema.learningMilestones)
      .where(
        and(
          eq(schema.learningMilestones.id, milestoneId),
          eq(schema.learningMilestones.goalId, goalId)
        )
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundError('Learning milestone not found for this goal.');
    }

    const now = new Date();
    const updates: Partial<typeof schema.learningMilestones.$inferInsert> = {
      updatedAt: now,
    };
    const changes: Record<string, { before: unknown; after: unknown }> = {};

    if (input.title !== undefined && input.title !== existing.title) {
      updates.title = input.title;
      changes.title = { before: existing.title, after: input.title };
    }
    if (input.notes !== undefined && input.notes !== existing.notes) {
      updates.notes = input.notes;
      changes.notes = { before: existing.notes, after: input.notes };
    }
    if (
      input.sortOrder !== undefined &&
      input.sortOrder !== existing.sortOrder
    ) {
      updates.sortOrder = input.sortOrder;
      changes.sortOrder = { before: existing.sortOrder, after: input.sortOrder };
    }
    if (
      input.isCompleted !== undefined &&
      input.isCompleted !== existing.isCompleted
    ) {
      updates.isCompleted = input.isCompleted;
      updates.completedAt = input.isCompleted ? now : null;
      changes.isCompleted = {
        before: existing.isCompleted,
        after: input.isCompleted,
      };
    }

    if (Object.keys(changes).length === 0) {
      return {
        milestone: existing,
        goalProgressPct: goal.progressPct,
        goalStatus: goal.status,
      };
    }

    const [updated] = await tx
      .update(schema.learningMilestones)
      .set(updates)
      .where(eq(schema.learningMilestones.id, milestoneId))
      .returning();

    const synced = await recalculateGoalProgress(tx, goalId, goal.status);

    await appendAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      entityType: 'milestone',
      entityId: updated.id,
      entityLabel: `${employee.employeeCode} · ${updated.title}`,
      action: 'update',
      changes: {
        ...changes,
        goalProgressPct: synced.progressPct,
        goalStatus: synced.status,
      },
    });

    return {
      milestone: updated,
      goalProgressPct: synced.progressPct,
      goalStatus: synced.status,
    };
  });
}

export async function deleteMilestone(
  database: NodePgDatabase<typeof schema>,
  goalId: number,
  milestoneId: number,
  actor: PublicUser
) {
  if (actor.role === 'employee') {
    throw new ForbiddenError(
      'Employees cannot delete assigned learning milestones.'
    );
  }

  return database.transaction(async (tx) => {
    const [goal] = await tx
      .select()
      .from(schema.developmentGoals)
      .where(eq(schema.developmentGoals.id, goalId))
      .for('update');

    if (!goal) {
      throw new NotFoundError('Development goal not found.');
    }

    const [employee] = await tx
      .select({
        id: schema.employees.id,
        employeeCode: schema.employees.employeeCode,
        departmentId: schema.employees.departmentId,
        employmentStatus: schema.employees.employmentStatus,
      })
      .from(schema.employees)
      .where(eq(schema.employees.id, goal.employeeId))
      .limit(1);

    if (!employee) {
      throw new NotFoundError('Employee record not found.');
    }

    assertGoalWritePermission(actor, employee);

    if (employee.employmentStatus === 'archived') {
      throw new ConflictError(
        'Cannot delete learning milestones for an archived employee.'
      );
    }

    const [existing] = await tx
      .select()
      .from(schema.learningMilestones)
      .where(
        and(
          eq(schema.learningMilestones.id, milestoneId),
          eq(schema.learningMilestones.goalId, goalId)
        )
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundError('Learning milestone not found for this goal.');
    }

    await tx
      .delete(schema.learningMilestones)
      .where(eq(schema.learningMilestones.id, milestoneId));

    const synced = await recalculateGoalProgress(tx, goalId, goal.status);

    await appendAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      entityType: 'milestone',
      entityId: existing.id,
      entityLabel: `${employee.employeeCode} · ${existing.title}`,
      action: 'delete',
      changes: {
        goalId,
        deletedTitle: existing.title,
        goalProgressPct: synced.progressPct,
        goalStatus: synced.status,
      },
    });

    return {
      deleted: true,
      milestoneId,
      goalProgressPct: synced.progressPct,
      goalStatus: synced.status,
    };
  });
}
