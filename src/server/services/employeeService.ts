import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../../db/schema.ts';
import { enforceWorkloadCheckinPrivacy } from '../middleware/auth.ts';
import type { PublicUser } from './authService.ts';
import { appendAuditLog } from '../utils/audit.ts';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../utils/errors.ts';
import {
  archiveActionSchema,
  createEmployeeSchema,
  listEmployeesQuerySchema,
  permanentDeleteEmployeeSchema,
  updateEmployeeSchema,
} from '../validation/employees.ts';

const EMPLOYEE_CODE_LOCK_KEY = 90422001;

function escapeLikePattern(term: string): string {
  return term.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function isPgUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: string }).code === '23505'
  );
}

function assertEmployeeReadPermission(
  actor: PublicUser,
  employee: { id: number; departmentId: number }
): void {
  if (actor.role === 'admin') {
    return;
  }
  if (actor.role === 'manager') {
    if (actor.departmentId === null || actor.departmentId !== employee.departmentId) {
      throw new ForbiddenError(
        'Managers may only access employees within their assigned department.'
      );
    }
    return;
  }
  if (actor.employeeId === null || actor.employeeId !== employee.id) {
    throw new ForbiddenError(
      'Employees may only access their own profile.'
    );
  }
}

export async function listEmployees(
  database: NodePgDatabase<typeof schema>,
  rawQuery: unknown,
  actor: PublicUser
) {
  const query = listEmployeesQuerySchema.parse(rawQuery);
  const conditions: SQL[] = [];

  // Role-based backend scoping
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
        'Managers may only view employees within their assigned department.'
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
    conditions.push(eq(schema.employees.id, actor.employeeId));
  } else if (query.departmentId !== undefined) {
    conditions.push(eq(schema.employees.departmentId, query.departmentId));
  }

  // Search across name, employee_code, and email
  if (query.search && query.search.length > 0) {
    const escaped = `%${escapeLikePattern(query.search)}%`;
    conditions.push(
      or(
        ilike(schema.employees.fullName, escaped),
        ilike(schema.employees.employeeCode, escaped),
        ilike(schema.employees.email, escaped)
      )!
    );
  }

  // Job title / designation filter
  if (query.designation && query.designation.length > 0) {
    const escapedDesig = `%${escapeLikePattern(query.designation)}%`;
    conditions.push(ilike(schema.employees.designation, escapedDesig));
  }

  // Status & archive filtering (archived hidden by default unless explicitly requested)
  if (query.status === 'active') {
    conditions.push(eq(schema.employees.employmentStatus, 'active'));
  } else if (query.status === 'on_leave') {
    conditions.push(eq(schema.employees.employmentStatus, 'on_leave'));
  } else if (query.status === 'archived') {
    conditions.push(eq(schema.employees.employmentStatus, 'archived'));
  } else if (query.status === 'all' || query.includeArchived) {
    // Include all statuses
  } else {
    conditions.push(ne(schema.employees.employmentStatus, 'archived'));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const sortDirection = query.sortOrder === 'desc' ? desc : asc;
  const orderByColumn = (() => {
    switch (query.sortBy) {
      case 'fullName':
        return sortDirection(schema.employees.fullName);
      case 'joiningDate':
        return sortDirection(schema.employees.joiningDate);
      case 'department':
        return sortDirection(schema.departments.name);
      case 'designation':
        return sortDirection(schema.employees.designation);
      case 'status':
        return sortDirection(schema.employees.employmentStatus);
      case 'createdAt':
        return sortDirection(schema.employees.createdAt);
      case 'employeeCode':
      default:
        return sortDirection(schema.employees.employeeCode);
    }
  })();

  const [{ totalItems }] = await database
    .select({ totalItems: sql<number>`count(*)::int` })
    .from(schema.employees)
    .innerJoin(
      schema.departments,
      eq(schema.employees.departmentId, schema.departments.id)
    )
    .where(whereClause);

  const offset = (query.page - 1) * query.pageSize;
  const rows = await database
    .select({
      id: schema.employees.id,
      employeeCode: schema.employees.employeeCode,
      fullName: schema.employees.fullName,
      email: schema.employees.email,
      phone: schema.employees.phone,
      location: schema.employees.location,
      departmentId: schema.employees.departmentId,
      departmentName: schema.departments.name,
      departmentCode: schema.departments.code,
      designation: schema.employees.designation,
      joiningDate: schema.employees.joiningDate,
      employmentStatus: schema.employees.employmentStatus,
      weeklyCapacityHours: schema.employees.weeklyCapacityHours,
      avatarUrl: schema.employees.avatarUrl,
      archivedAt: schema.employees.archivedAt,
      createdAt: schema.employees.createdAt,
      updatedAt: schema.employees.updatedAt,
    })
    .from(schema.employees)
    .innerJoin(
      schema.departments,
      eq(schema.employees.departmentId, schema.departments.id)
    )
    .where(whereClause)
    .orderBy(orderByColumn, asc(schema.employees.id))
    .limit(query.pageSize)
    .offset(offset);

  const totalPages =
    totalItems === 0 ? 0 : Math.ceil(totalItems / query.pageSize);

  return {
    items: rows,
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

export async function getEmployeeById(
  database: NodePgDatabase<typeof schema>,
  employeeId: number,
  actor: PublicUser
) {
  const [row] = await database
    .select({
      id: schema.employees.id,
      employeeCode: schema.employees.employeeCode,
      fullName: schema.employees.fullName,
      email: schema.employees.email,
      phone: schema.employees.phone,
      location: schema.employees.location,
      departmentId: schema.employees.departmentId,
      departmentName: schema.departments.name,
      departmentCode: schema.departments.code,
      designation: schema.employees.designation,
      joiningDate: schema.employees.joiningDate,
      employmentStatus: schema.employees.employmentStatus,
      weeklyCapacityHours: schema.employees.weeklyCapacityHours,
      avatarUrl: schema.employees.avatarUrl,
      bio: schema.employees.bio,
      archivedAt: schema.employees.archivedAt,
      createdAt: schema.employees.createdAt,
      updatedAt: schema.employees.updatedAt,
    })
    .from(schema.employees)
    .innerJoin(
      schema.departments,
      eq(schema.employees.departmentId, schema.departments.id)
    )
    .where(eq(schema.employees.id, employeeId))
    .limit(1);

  if (!row) {
    throw new NotFoundError('Employee record not found.');
  }

  assertEmployeeReadPermission(actor, row);
  return row;
}

export async function createEmployee(
  database: NodePgDatabase<typeof schema>,
  rawInput: unknown,
  actor: PublicUser
) {
  const input = createEmployeeSchema.parse(rawInput);

  try {
    return await database.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(${EMPLOYEE_CODE_LOCK_KEY})`
      );

      const [department] = await tx
        .select({
          id: schema.departments.id,
          name: schema.departments.name,
          code: schema.departments.code,
        })
        .from(schema.departments)
        .where(eq(schema.departments.id, input.departmentId))
        .limit(1);

      if (!department) {
        throw new NotFoundError('Selected department does not exist.');
      }

      const [emailConflict] = await tx
        .select({ id: schema.employees.id })
        .from(schema.employees)
        .where(eq(schema.employees.email, input.email))
        .limit(1);

      if (emailConflict) {
        throw new ConflictError(
          'An employee with this work email already exists.'
        );
      }

      let employeeCode = input.employeeCode;
      if (employeeCode) {
        const [codeConflict] = await tx
          .select({ id: schema.employees.id })
          .from(schema.employees)
          .where(eq(schema.employees.employeeCode, employeeCode))
          .limit(1);

        if (codeConflict) {
          throw new ConflictError(
            'An employee with this employee code already exists.'
          );
        }
      } else {
        const maxNumResult = await tx.execute(sql`
          SELECT COALESCE(
            MAX(CAST(SUBSTRING(employee_code FROM '^KS-([0-9]+)$') AS INTEGER)),
            1000
          ) AS max_num
          FROM employees
          WHERE employee_code ~ '^KS-[0-9]+$'
        `);
        const maxNum = Number(
          (maxNumResult.rows[0] as { max_num?: string | number } | undefined)
            ?.max_num ?? 1000
        );
        employeeCode = `KS-${maxNum + 1}`;
      }

      const [created] = await tx
        .insert(schema.employees)
        .values({
          employeeCode,
          fullName: input.fullName,
          email: input.email,
          phone: input.phone,
          location: input.location,
          departmentId: input.departmentId,
          designation: input.designation,
          joiningDate: input.joiningDate,
          employmentStatus: input.employmentStatus,
          weeklyCapacityHours: input.weeklyCapacityHours,
          avatarUrl: input.avatarUrl,
          bio: input.bio,
        })
        .returning();

      await appendAuditLog(tx, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        entityType: 'employee',
        entityId: created.id,
        entityLabel: `${created.employeeCode} · ${created.fullName}`,
        action: 'create',
        changes: {
          employeeCode: created.employeeCode,
          fullName: created.fullName,
          email: created.email,
          departmentId: created.departmentId,
          designation: created.designation,
          employmentStatus: created.employmentStatus,
        },
      });

      return {
        ...created,
        departmentName: department.name,
        departmentCode: department.code,
      };
    });
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      throw new ConflictError(
        'An employee with this email or employee code already exists.'
      );
    }
    throw err;
  }
}

export async function updateEmployee(
  database: NodePgDatabase<typeof schema>,
  employeeId: number,
  rawInput: unknown,
  actor: PublicUser
) {
  const input = updateEmployeeSchema.parse(rawInput);

  try {
    return await database.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(schema.employees)
        .where(eq(schema.employees.id, employeeId))
        .limit(1);

      if (!existing) {
        throw new NotFoundError('Employee record not found.');
      }

      if (actor.role === 'manager') {
        if (
          actor.departmentId === null ||
          actor.departmentId !== existing.departmentId
        ) {
          throw new ForbiddenError(
            'Managers may only update employees within their assigned department.'
          );
        }
        if (
          input.departmentId !== undefined &&
          input.departmentId !== existing.departmentId
        ) {
          throw new ForbiddenError(
            'Only administrators may transfer employees across departments.'
          );
        }
      }

      if (existing.employmentStatus === 'archived') {
        throw new ConflictError(
          'Archived employees must be restored before editing profile details.'
        );
      }

      if (
        input.departmentId !== undefined &&
        input.departmentId !== existing.departmentId
      ) {
        const [dept] = await tx
          .select({ id: schema.departments.id })
          .from(schema.departments)
          .where(eq(schema.departments.id, input.departmentId))
          .limit(1);
        if (!dept) {
          throw new NotFoundError('Selected department does not exist.');
        }
      }

      if (input.email !== undefined && input.email !== existing.email) {
        const [emailConflict] = await tx
          .select({ id: schema.employees.id })
          .from(schema.employees)
          .where(
            and(
              eq(schema.employees.email, input.email),
              ne(schema.employees.id, employeeId)
            )
          )
          .limit(1);
        if (emailConflict) {
          throw new ConflictError(
            'An employee with this work email already exists.'
          );
        }
      }

      const updates: Partial<typeof schema.employees.$inferInsert> = {
        updatedAt: new Date(),
      };
      const changes: Record<string, { before: unknown; after: unknown }> = {};

      const trackableFields = [
        'fullName',
        'email',
        'phone',
        'location',
        'departmentId',
        'designation',
        'joiningDate',
        'employmentStatus',
        'weeklyCapacityHours',
        'avatarUrl',
        'bio',
      ] as const;

      for (const field of trackableFields) {
        const nextVal = input[field];
        if (nextVal !== undefined && nextVal !== existing[field]) {
          (updates as Record<string, unknown>)[field] = nextVal;
          changes[field] = { before: existing[field], after: nextVal };
        }
      }

      if (Object.keys(changes).length === 0) {
        const [dept] = await tx
          .select({
            name: schema.departments.name,
            code: schema.departments.code,
          })
          .from(schema.departments)
          .where(eq(schema.departments.id, existing.departmentId))
          .limit(1);
        return {
          ...existing,
          departmentName: dept?.name ?? '',
          departmentCode: dept?.code ?? '',
        };
      }

      const [updated] = await tx
        .update(schema.employees)
        .set(updates)
        .where(eq(schema.employees.id, employeeId))
        .returning();

      const [dept] = await tx
        .select({
          name: schema.departments.name,
          code: schema.departments.code,
        })
        .from(schema.departments)
        .where(eq(schema.departments.id, updated.departmentId))
        .limit(1);

      await appendAuditLog(tx, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        entityType: 'employee',
        entityId: updated.id,
        entityLabel: `${updated.employeeCode} · ${updated.fullName}`,
        action: 'update',
        changes,
      });

      return {
        ...updated,
        departmentName: dept?.name ?? '',
        departmentCode: dept?.code ?? '',
      };
    });
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      throw new ConflictError(
        'An employee with this work email already exists.'
      );
    }
    throw err;
  }
}

export async function archiveEmployee(
  database: NodePgDatabase<typeof schema>,
  employeeId: number,
  rawInput: unknown,
  actor: PublicUser
) {
  const input = archiveActionSchema.parse(rawInput ?? {});

  return database.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.employees)
      .where(eq(schema.employees.id, employeeId))
      .limit(1);

    if (!existing) {
      throw new NotFoundError('Employee record not found.');
    }

    if (existing.employmentStatus === 'archived') {
      throw new ConflictError('Employee record is already archived.');
    }

    const now = new Date();
    const [archived] = await tx
      .update(schema.employees)
      .set({
        employmentStatus: 'archived',
        archivedAt: now,
        updatedAt: now,
      })
      .where(eq(schema.employees.id, employeeId))
      .returning();

    await appendAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      entityType: 'employee',
      entityId: archived.id,
      entityLabel: `${archived.employeeCode} · ${archived.fullName}`,
      action: 'archive',
      changes: {
        employmentStatus: {
          before: existing.employmentStatus,
          after: 'archived',
        },
        ...(input.reason ? { reason: input.reason } : {}),
      },
    });

    return archived;
  });
}

export async function restoreEmployee(
  database: NodePgDatabase<typeof schema>,
  employeeId: number,
  actor: PublicUser
) {
  return database.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.employees)
      .where(eq(schema.employees.id, employeeId))
      .limit(1);

    if (!existing) {
      throw new NotFoundError('Employee record not found.');
    }

    if (existing.employmentStatus !== 'archived') {
      throw new ConflictError('Only archived employees can be restored.');
    }

    const now = new Date();
    const [restored] = await tx
      .update(schema.employees)
      .set({
        employmentStatus: 'active',
        archivedAt: null,
        updatedAt: now,
      })
      .where(eq(schema.employees.id, employeeId))
      .returning();

    await appendAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      entityType: 'employee',
      entityId: restored.id,
      entityLabel: `${restored.employeeCode} · ${restored.fullName}`,
      action: 'restore',
      changes: {
        employmentStatus: {
          before: 'archived',
          after: 'active',
        },
      },
    });

    return restored;
  });
}

export async function permanentlyDeleteEmployee(
  database: NodePgDatabase<typeof schema>,
  employeeId: number,
  rawInput: unknown,
  actor: PublicUser
) {
  const input = permanentDeleteEmployeeSchema.parse(rawInput);

  return database.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.employees)
      .where(eq(schema.employees.id, employeeId))
      .limit(1);

    if (!existing) {
      throw new NotFoundError('Employee record not found.');
    }

    if (input.confirmEmployeeCode !== existing.employeeCode) {
      throw new BadRequestError(
        `Permanent deletion confirmation failed. Enter exact employee code "${existing.employeeCode}".`
      );
    }

    // Protect last active administrator integrity
    const [linkedUser] = await tx
      .select({
        id: schema.users.id,
        role: schema.users.role,
        isActive: schema.users.isActive,
      })
      .from(schema.users)
      .where(eq(schema.users.employeeId, employeeId))
      .limit(1);

    if (linkedUser && linkedUser.role === 'admin') {
      const [{ otherActiveAdmins }] = await tx
        .select({ otherActiveAdmins: sql<number>`count(*)::int` })
        .from(schema.users)
        .where(
          and(
            eq(schema.users.role, 'admin'),
            eq(schema.users.isActive, true),
            ne(schema.users.id, linkedUser.id)
          )
        );

      if (otherActiveAdmins === 0) {
        throw new ConflictError(
          'Cannot delete the employee record linked to the last active administrator.'
        );
      }
    }

    // Prevent cascading destruction of historical development, workload, or recognition records
    const [{ goalsCount }] = await tx
      .select({ goalsCount: sql<number>`count(*)::int` })
      .from(schema.developmentGoals)
      .where(eq(schema.developmentGoals.employeeId, employeeId));

    const [{ tasksCount }] = await tx
      .select({ tasksCount: sql<number>`count(*)::int` })
      .from(schema.workloadTasks)
      .where(eq(schema.workloadTasks.employeeId, employeeId));

    const [{ checkinsCount }] = await tx
      .select({ checkinsCount: sql<number>`count(*)::int` })
      .from(schema.workloadCheckins)
      .where(eq(schema.workloadCheckins.employeeId, employeeId));

    const [{ followupsCount }] = await tx
      .select({ followupsCount: sql<number>`count(*)::int` })
      .from(schema.workloadFollowups)
      .where(eq(schema.workloadFollowups.employeeId, employeeId));

    const [{ recognitionsCount }] = await tx
      .select({ recognitionsCount: sql<number>`count(*)::int` })
      .from(schema.recognitions)
      .where(eq(schema.recognitions.recipientEmployeeId, employeeId));

    const totalHistoricalRecords =
      goalsCount +
      tasksCount +
      checkinsCount +
      followupsCount +
      recognitionsCount;

    if (totalHistoricalRecords > 0) {
      throw new ConflictError(
        'Cannot permanently delete an employee with historical growth, workload, or recognition records. Archive this employee instead to preserve organisational history.'
      );
    }

    // Record append-only deletion snapshot before removing employee row
    await appendAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      entityType: 'employee',
      entityId: existing.id,
      entityLabel: `${existing.employeeCode} · ${existing.fullName}`,
      action: 'delete',
      changes: {
        permanentlyDeleted: true,
        employeeCode: existing.employeeCode,
        email: existing.email,
        departmentId: existing.departmentId,
        previousStatus: existing.employmentStatus,
      },
    });

    await tx
      .delete(schema.employees)
      .where(eq(schema.employees.id, employeeId));

    return {
      deleted: true,
      id: existing.id,
      employeeCode: existing.employeeCode,
    };
  });
}

export async function getEmployee360Profile(
  database: NodePgDatabase<typeof schema>,
  employeeId: number,
  actor: PublicUser
) {
  const employee = await getEmployeeById(database, employeeId, actor);

  const [
    skillsRows,
    targetRows,
    goalRows,
    taskRows,
    checkinRows,
    followupRows,
    recognitionRows,
    auditRows,
  ] = await Promise.all([
    database
      .select({
        id: schema.employeeSkills.id,
        skillId: schema.skillsCatalog.id,
        skillName: schema.skillsCatalog.name,
        category: schema.skillsCatalog.category,
        proficiencyLevel: schema.employeeSkills.proficiencyLevel,
        yearsExperience: schema.employeeSkills.yearsExperience,
        updatedAt: schema.employeeSkills.updatedAt,
      })
      .from(schema.employeeSkills)
      .innerJoin(
        schema.skillsCatalog,
        eq(schema.employeeSkills.skillId, schema.skillsCatalog.id)
      )
      .where(eq(schema.employeeSkills.employeeId, employeeId))
      .orderBy(desc(schema.employeeSkills.proficiencyLevel), asc(schema.skillsCatalog.name)),

    database
      .select({
        skillId: schema.skillsCatalog.id,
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
      .select()
      .from(schema.developmentGoals)
      .where(eq(schema.developmentGoals.employeeId, employeeId))
      .orderBy(desc(schema.developmentGoals.createdAt)),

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

    database
      .select()
      .from(schema.recognitions)
      .where(
        actor.role === 'admin'
          ? eq(schema.recognitions.recipientEmployeeId, employeeId)
          : and(
              eq(schema.recognitions.recipientEmployeeId, employeeId),
              eq(schema.recognitions.moderationStatus, 'approved')
            )
      )
      .orderBy(desc(schema.recognitions.createdAt)),

    actor.role === 'admin'
      ? database
          .select({
            id: schema.auditLogs.id,
            actorEmail: schema.auditLogs.actorEmail,
            actorRole: schema.auditLogs.actorRole,
            entityType: schema.auditLogs.entityType,
            entityId: schema.auditLogs.entityId,
            entityLabel: schema.auditLogs.entityLabel,
            action: schema.auditLogs.action,
            changesJson: schema.auditLogs.changesJson,
            createdAt: schema.auditLogs.createdAt,
          })
          .from(schema.auditLogs)
          .where(
            and(
              eq(schema.auditLogs.entityType, 'employee'),
              eq(schema.auditLogs.entityId, employeeId)
            )
          )
          .orderBy(desc(schema.auditLogs.createdAt))
          .limit(50)
      : Promise.resolve([]),
  ]);

  // Attach milestones to goals
  let goalsWithMilestones: Array<
    typeof schema.developmentGoals.$inferSelect & {
      milestones: Array<typeof schema.learningMilestones.$inferSelect>;
    }
  > = [];

  if (goalRows.length > 0) {
    const goalIds = goalRows.map((g) => g.id);
    const milestones = await database
      .select()
      .from(schema.learningMilestones)
      .where(inArray(schema.learningMilestones.goalId, goalIds))
      .orderBy(asc(schema.learningMilestones.sortOrder), asc(schema.learningMilestones.id));

    const milestoneMap = new Map<
      number,
      Array<typeof schema.learningMilestones.$inferSelect>
    >();
    for (const ms of milestones) {
      const list = milestoneMap.get(ms.goalId) ?? [];
      list.push(ms);
      milestoneMap.set(ms.goalId, list);
    }

    goalsWithMilestones = goalRows.map((g) => ({
      ...g,
      milestones: milestoneMap.get(g.id) ?? [],
    }));
  }

  // Compute skill gaps against department targets
  const currentProficiencyBySkill = new Map(
    skillsRows.map((s) => [s.skillId, s.proficiencyLevel])
  );
  const skillGaps = targetRows.map((target) => {
    const currentProficiency = currentProficiencyBySkill.get(target.skillId) ?? 0;
    return {
      ...target,
      currentProficiency,
      gap: Math.max(0, target.targetProficiency - currentProficiency),
    };
  });

  // Enforce backend workload check-in privacy for non-owners (including admins/managers)
  const sanitizedCheckins = checkinRows.map((ci) =>
    enforceWorkloadCheckinPrivacy(ci, { employeeId: actor.employeeId })
  );

  // Follow-up visibility: managers & admins see action details; employees see status/actionType summary without internal manager notes
  const sanitizedFollowups = followupRows.map((fu) =>
    actor.role === 'employee'
      ? {
          id: fu.id,
          employeeId: fu.employeeId,
          actionType: fu.actionType,
          status: fu.status,
          resolvedAt: fu.resolvedAt,
          createdAt: fu.createdAt,
        }
      : fu
  );

  const activeTaskHours = taskRows
    .filter((t) => t.status !== 'completed')
    .reduce((sum, t) => sum + Number(t.estimatedHours), 0);

  return {
    overview: employee,
    skillsAndGaps: {
      skills: skillsRows,
      departmentTargets: skillGaps,
    },
    growthAndMilestones: {
      goals: goalsWithMilestones,
    },
    workloadAndPulse: {
      weeklyCapacityHours: employee.weeklyCapacityHours,
      activeAssignedHours: activeTaskHours,
      tasks: taskRows,
      checkins: sanitizedCheckins,
      followups: sanitizedFollowups,
    },
    achievementsAndAudit: {
      recognitions: recognitionRows,
      auditHistory: auditRows,
    },
  };
}
