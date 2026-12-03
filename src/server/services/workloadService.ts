import {
  and,
  asc,
  desc,
  eq,
  ilike,
  lt,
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
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../utils/errors.ts';
import {
  createCheckinSchema,
  createFollowupSchema,
  createTaskSchema,
  listCheckinsQuerySchema,
  listFollowupsQuerySchema,
  listTasksQuerySchema,
  updateCheckinSchema,
  updateFollowupSchema,
  updateTaskSchema,
} from '../validation/workload.ts';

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

function getTodayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function assertEmployeeReadScope(
  actor: PublicUser,
  employee: { id: number; departmentId: number },
  resourceLabel: string
): void {
  if (actor.role === 'admin') return;
  if (actor.role === 'manager') {
    if (
      actor.departmentId === null ||
      actor.departmentId !== employee.departmentId
    ) {
      throw new ForbiddenError(
        `Managers may only access ${resourceLabel} within their assigned department.`
      );
    }
    return;
  }
  if (actor.employeeId === null || actor.employeeId !== employee.id) {
    throw new ForbiddenError(
      `Employees may only access their own ${resourceLabel}.`
    );
  }
}

function assertManagerOrAdminDeptScope(
  actor: PublicUser,
  departmentId: number,
  resourceLabel: string
): void {
  if (actor.role === 'admin') return;
  if (actor.role === 'manager') {
    if (
      actor.departmentId === null ||
      actor.departmentId !== departmentId
    ) {
      throw new ForbiddenError(
        `Managers may only manage ${resourceLabel} within their assigned department.`
      );
    }
    return;
  }
  throw new ForbiddenError(
    `Employees do not have permission to manage ${resourceLabel}.`
  );
}

// ============================================================================
// 1. Workload Tasks
// ============================================================================

export async function listTasks(
  database: NodePgDatabase<typeof schema>,
  rawQuery: unknown,
  actor: PublicUser
) {
  const query = listTasksQuerySchema.parse(rawQuery);
  const conditions: SQL[] = [];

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
        'Managers may only view workload tasks within their assigned department.'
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
        'Employees may only view their own assigned workload tasks.'
      );
    }
    if (
      query.departmentId !== undefined &&
      actor.departmentId !== null &&
      query.departmentId !== actor.departmentId
    ) {
      throw new ForbiddenError(
        'Employees may not query workload tasks across departments.'
      );
    }
    conditions.push(eq(schema.workloadTasks.employeeId, actor.employeeId));
  } else if (query.departmentId !== undefined) {
    conditions.push(eq(schema.employees.departmentId, query.departmentId));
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
          'Managers may only view workload tasks for employees in their assigned department.'
        );
      }
    }
    conditions.push(eq(schema.workloadTasks.employeeId, query.employeeId));
  }

  if (query.search && query.search.length > 0) {
    const pattern = `%${escapeLikePattern(query.search)}%`;
    conditions.push(
      or(
        ilike(schema.workloadTasks.title, pattern),
        ilike(schema.workloadTasks.projectArea, pattern)
      )!
    );
  }

  if (query.status) {
    conditions.push(eq(schema.workloadTasks.status, query.status));
  }
  if (query.priority) {
    conditions.push(eq(schema.workloadTasks.priority, query.priority));
  }
  if (query.overdueOnly) {
    const today = getTodayIsoDate();
    conditions.push(
      and(
        ne(schema.workloadTasks.status, 'completed'),
        lt(schema.workloadTasks.dueDate, today)
      )!
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const dir = query.sortOrder === 'desc' ? desc : asc;
  const orderByCol = (() => {
    switch (query.sortBy) {
      case 'priority':
        return dir(schema.workloadTasks.priority);
      case 'status':
        return dir(schema.workloadTasks.status);
      case 'estimatedHours':
        return dir(schema.workloadTasks.estimatedHours);
      case 'title':
        return dir(schema.workloadTasks.title);
      case 'createdAt':
        return dir(schema.workloadTasks.createdAt);
      case 'dueDate':
      default:
        return dir(schema.workloadTasks.dueDate);
    }
  })();

  const [{ totalItems }] = await database
    .select({ totalItems: sql<number>`count(*)::int` })
    .from(schema.workloadTasks)
    .innerJoin(
      schema.employees,
      eq(schema.workloadTasks.employeeId, schema.employees.id)
    )
    .where(whereClause);

  const offset = (query.page - 1) * query.pageSize;
  const rows = await database
    .select({
      id: schema.workloadTasks.id,
      employeeId: schema.workloadTasks.employeeId,
      employeeCode: schema.employees.employeeCode,
      employeeName: schema.employees.fullName,
      departmentId: schema.employees.departmentId,
      departmentCode: schema.departments.code,
      departmentName: schema.departments.name,
      title: schema.workloadTasks.title,
      projectArea: schema.workloadTasks.projectArea,
      estimatedHours: schema.workloadTasks.estimatedHours,
      priority: schema.workloadTasks.priority,
      status: schema.workloadTasks.status,
      dueDate: schema.workloadTasks.dueDate,
      createdAt: schema.workloadTasks.createdAt,
      updatedAt: schema.workloadTasks.updatedAt,
    })
    .from(schema.workloadTasks)
    .innerJoin(
      schema.employees,
      eq(schema.workloadTasks.employeeId, schema.employees.id)
    )
    .innerJoin(
      schema.departments,
      eq(schema.employees.departmentId, schema.departments.id)
    )
    .where(whereClause)
    .orderBy(orderByCol, asc(schema.workloadTasks.id))
    .limit(query.pageSize)
    .offset(offset);

  const today = getTodayIsoDate();
  const items = rows.map((row) => ({
    ...row,
    estimatedHours: Number(row.estimatedHours),
    isOverdue:
      row.status !== 'completed' && row.dueDate !== null && row.dueDate < today,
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

export async function getTaskById(
  database: NodePgDatabase<typeof schema>,
  taskId: number,
  actor: PublicUser
) {
  const [row] = await database
    .select({
      id: schema.workloadTasks.id,
      employeeId: schema.workloadTasks.employeeId,
      employeeCode: schema.employees.employeeCode,
      employeeName: schema.employees.fullName,
      departmentId: schema.employees.departmentId,
      departmentCode: schema.departments.code,
      departmentName: schema.departments.name,
      title: schema.workloadTasks.title,
      projectArea: schema.workloadTasks.projectArea,
      estimatedHours: schema.workloadTasks.estimatedHours,
      priority: schema.workloadTasks.priority,
      status: schema.workloadTasks.status,
      dueDate: schema.workloadTasks.dueDate,
      createdAt: schema.workloadTasks.createdAt,
      updatedAt: schema.workloadTasks.updatedAt,
    })
    .from(schema.workloadTasks)
    .innerJoin(
      schema.employees,
      eq(schema.workloadTasks.employeeId, schema.employees.id)
    )
    .innerJoin(
      schema.departments,
      eq(schema.employees.departmentId, schema.departments.id)
    )
    .where(eq(schema.workloadTasks.id, taskId))
    .limit(1);

  if (!row) {
    throw new NotFoundError('Workload task not found.');
  }

  assertEmployeeReadScope(
    actor,
    { id: row.employeeId, departmentId: row.departmentId },
    'workload tasks'
  );

  const today = getTodayIsoDate();
  return {
    ...row,
    estimatedHours: Number(row.estimatedHours),
    isOverdue:
      row.status !== 'completed' && row.dueDate !== null && row.dueDate < today,
  };
}

export async function createTask(
  database: NodePgDatabase<typeof schema>,
  rawInput: unknown,
  actor: PublicUser
) {
  if (actor.role === 'employee') {
    throw new ForbiddenError(
      'Employees cannot create or assign workload tasks.'
    );
  }

  const input = createTaskSchema.parse(rawInput);

  return database.transaction(async (tx) => {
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
      throw new NotFoundError('Target employee record not found.');
    }

    assertManagerOrAdminDeptScope(
      actor,
      employee.departmentId,
      'workload tasks'
    );

    if (employee.employmentStatus === 'archived') {
      throw new ConflictError(
        'Cannot assign workload tasks to an archived employee.'
      );
    }

    const formattedHours = input.estimatedHours.toFixed(1);
    const [created] = await tx
      .insert(schema.workloadTasks)
      .values({
        employeeId: employee.id,
        title: input.title,
        projectArea: input.projectArea,
        estimatedHours: formattedHours,
        priority: input.priority,
        status: input.status,
        dueDate: input.dueDate ?? null,
      })
      .returning();

    await appendAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      entityType: 'workload_task',
      entityId: created.id,
      entityLabel: `${employee.employeeCode} · ${created.title}`,
      action: 'create',
      changes: {
        employeeId: created.employeeId,
        title: created.title,
        projectArea: created.projectArea,
        estimatedHours: created.estimatedHours,
        priority: created.priority,
        status: created.status,
        dueDate: created.dueDate,
      },
    });

    return {
      ...created,
      estimatedHours: Number(created.estimatedHours),
    };
  });
}

export async function updateTask(
  database: NodePgDatabase<typeof schema>,
  taskId: number,
  rawInput: unknown,
  actor: PublicUser
) {
  const input = updateTaskSchema.parse(rawInput);

  return database.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.workloadTasks)
      .where(eq(schema.workloadTasks.id, taskId))
      .for('update');

    if (!existing) {
      throw new NotFoundError('Workload task not found.');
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
      throw new NotFoundError('Assigned employee record not found.');
    }

    // Role & scope enforcement
    if (actor.role === 'employee') {
      if (actor.employeeId === null || actor.employeeId !== employee.id) {
        throw new ForbiddenError(
          'Employees may only update their own assigned tasks.'
        );
      }
      if (
        input.employeeId !== undefined ||
        input.title !== undefined ||
        input.projectArea !== undefined ||
        input.estimatedHours !== undefined ||
        input.priority !== undefined ||
        input.dueDate !== undefined
      ) {
        throw new ForbiddenError(
          'Employees may only update task status on their assigned tasks.'
        );
      }
    } else if (actor.role === 'manager') {
      if (
        actor.departmentId === null ||
        actor.departmentId !== employee.departmentId
      ) {
        throw new ForbiddenError(
          'Managers may only update workload tasks within their assigned department.'
        );
      }
    }

    if (employee.employmentStatus === 'archived') {
      throw new ConflictError(
        'Cannot update workload tasks for an archived employee.'
      );
    }

    // Reassignment validation (admin or same-department manager)
    let targetEmployeeCode = employee.employeeCode;
    if (
      input.employeeId !== undefined &&
      input.employeeId !== existing.employeeId
    ) {
      const [nextEmp] = await tx
        .select({
          id: schema.employees.id,
          employeeCode: schema.employees.employeeCode,
          departmentId: schema.employees.departmentId,
          employmentStatus: schema.employees.employmentStatus,
        })
        .from(schema.employees)
        .where(eq(schema.employees.id, input.employeeId))
        .limit(1);

      if (!nextEmp) {
        throw new NotFoundError('Target employee record not found.');
      }

      if (
        actor.role === 'manager' &&
        nextEmp.departmentId !== actor.departmentId
      ) {
        throw new ForbiddenError(
          'Managers may not reassign workload tasks outside their assigned department.'
        );
      }

      if (nextEmp.employmentStatus === 'archived') {
        throw new ConflictError(
          'Cannot reassign workload tasks to an archived employee.'
        );
      }

      targetEmployeeCode = nextEmp.employeeCode;
    }

    const updates: Partial<typeof schema.workloadTasks.$inferInsert> = {
      updatedAt: new Date(),
    };
    const changes: Record<string, { before: unknown; after: unknown }> = {};

    if (
      input.employeeId !== undefined &&
      input.employeeId !== existing.employeeId
    ) {
      updates.employeeId = input.employeeId;
      changes.employeeId = {
        before: existing.employeeId,
        after: input.employeeId,
      };
    }
    if (input.title !== undefined && input.title !== existing.title) {
      updates.title = input.title;
      changes.title = { before: existing.title, after: input.title };
    }
    if (
      input.projectArea !== undefined &&
      input.projectArea !== existing.projectArea
    ) {
      updates.projectArea = input.projectArea;
      changes.projectArea = {
        before: existing.projectArea,
        after: input.projectArea,
      };
    }
    if (input.estimatedHours !== undefined) {
      const nextHours = input.estimatedHours.toFixed(1);
      if (nextHours !== existing.estimatedHours) {
        updates.estimatedHours = nextHours;
        changes.estimatedHours = {
          before: existing.estimatedHours,
          after: nextHours,
        };
      }
    }
    if (input.priority !== undefined && input.priority !== existing.priority) {
      updates.priority = input.priority;
      changes.priority = { before: existing.priority, after: input.priority };
    }
    if (input.status !== undefined && input.status !== existing.status) {
      updates.status = input.status;
      changes.status = { before: existing.status, after: input.status };
    }
    if (input.dueDate !== undefined && input.dueDate !== existing.dueDate) {
      updates.dueDate = input.dueDate;
      changes.dueDate = { before: existing.dueDate, after: input.dueDate };
    }

    if (Object.keys(changes).length === 0) {
      return {
        ...existing,
        estimatedHours: Number(existing.estimatedHours),
      };
    }

    const [updated] = await tx
      .update(schema.workloadTasks)
      .set(updates)
      .where(eq(schema.workloadTasks.id, taskId))
      .returning();

    await appendAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      entityType: 'workload_task',
      entityId: updated.id,
      entityLabel: `${targetEmployeeCode} · ${updated.title}`,
      action: 'update',
      changes,
    });

    return {
      ...updated,
      estimatedHours: Number(updated.estimatedHours),
    };
  });
}

export async function deleteTask(
  database: NodePgDatabase<typeof schema>,
  taskId: number,
  actor: PublicUser
) {
  if (actor.role === 'employee') {
    throw new ForbiddenError(
      'Employees cannot delete workload tasks.'
    );
  }

  return database.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.workloadTasks)
      .where(eq(schema.workloadTasks.id, taskId))
      .for('update');

    if (!existing) {
      throw new NotFoundError('Workload task not found.');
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
      throw new NotFoundError('Assigned employee record not found.');
    }

    assertManagerOrAdminDeptScope(
      actor,
      employee.departmentId,
      'workload tasks'
    );

    if (employee.employmentStatus === 'archived') {
      throw new ConflictError(
        'Cannot delete workload tasks for an archived employee.'
      );
    }

    // Preserve integrity if referenced by a recognition record
    const [linkedRecognition] = await tx
      .select({ id: schema.recognitions.id })
      .from(schema.recognitions)
      .where(eq(schema.recognitions.relatedTaskId, taskId))
      .limit(1);

    if (linkedRecognition) {
      throw new ConflictError(
        'Cannot delete a workload task referenced by a recognition record; mark it completed instead.'
      );
    }

    await appendAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      entityType: 'workload_task',
      entityId: existing.id,
      entityLabel: `${employee.employeeCode} · ${existing.title}`,
      action: 'delete',
      changes: {
        employeeId: existing.employeeId,
        title: existing.title,
        status: existing.status,
        estimatedHours: existing.estimatedHours,
      },
    });

    await tx
      .delete(schema.workloadTasks)
      .where(eq(schema.workloadTasks.id, taskId));

    return {
      deleted: true,
      id: existing.id,
    };
  });
}

// ============================================================================
// 2. Voluntary Workload Check-ins
// ============================================================================

export async function listCheckins(
  database: NodePgDatabase<typeof schema>,
  rawQuery: unknown,
  actor: PublicUser
) {
  const query = listCheckinsQuerySchema.parse(rawQuery);
  const conditions: SQL[] = [];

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
        'Managers may only access check-ins within their assigned department.'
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
        'Employees may only view their own workload check-ins.'
      );
    }
    conditions.push(eq(schema.workloadCheckins.employeeId, actor.employeeId));
  } else if (query.departmentId !== undefined) {
    conditions.push(eq(schema.employees.departmentId, query.departmentId));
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
          'Managers may only view check-ins for employees in their assigned department.'
        );
      }
    }
    conditions.push(eq(schema.workloadCheckins.employeeId, query.employeeId));
  }

  if (query.weekStartDate) {
    conditions.push(
      eq(schema.workloadCheckins.weekStartDate, query.weekStartDate)
    );
  }
  if (query.privacyLevel) {
    conditions.push(
      eq(schema.workloadCheckins.privacyLevel, query.privacyLevel)
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [{ totalItems }] = await database
    .select({ totalItems: sql<number>`count(*)::int` })
    .from(schema.workloadCheckins)
    .innerJoin(
      schema.employees,
      eq(schema.workloadCheckins.employeeId, schema.employees.id)
    )
    .where(whereClause);

  const offset = (query.page - 1) * query.pageSize;
  const rows = await database
    .select({
      id: schema.workloadCheckins.id,
      employeeId: schema.workloadCheckins.employeeId,
      employeeCode: schema.employees.employeeCode,
      employeeName: schema.employees.fullName,
      departmentId: schema.employees.departmentId,
      departmentCode: schema.departments.code,
      weekStartDate: schema.workloadCheckins.weekStartDate,
      regularHours: schema.workloadCheckins.regularHours,
      overtimeHours: schema.workloadCheckins.overtimeHours,
      energyLevel: schema.workloadCheckins.energyLevel,
      note: schema.workloadCheckins.note,
      privacyLevel: schema.workloadCheckins.privacyLevel,
      createdAt: schema.workloadCheckins.createdAt,
      updatedAt: schema.workloadCheckins.updatedAt,
    })
    .from(schema.workloadCheckins)
    .innerJoin(
      schema.employees,
      eq(schema.workloadCheckins.employeeId, schema.employees.id)
    )
    .innerJoin(
      schema.departments,
      eq(schema.employees.departmentId, schema.departments.id)
    )
    .where(whereClause)
    .orderBy(
      desc(schema.workloadCheckins.weekStartDate),
      asc(schema.workloadCheckins.id)
    )
    .limit(query.pageSize)
    .offset(offset);

  // Privacy enforcement: redact individual energyLevel & note for aggregate_only when requester is not owner
  const items = rows.map((row) => {
    const sanitized = enforceWorkloadCheckinPrivacy(row, {
      employeeId: actor.employeeId,
    });
    const isAggregateRestricted =
      sanitized.privacyRedacted && actor.employeeId !== row.employeeId;
    return {
      ...sanitized,
      // When aggregate_only and viewed by manager/admin, also suppress contributor identity fields
      employeeCode: isAggregateRestricted ? null : sanitized.employeeCode,
      employeeName: isAggregateRestricted ? null : sanitized.employeeName,
      regularHours: Number(sanitized.regularHours),
      overtimeHours: Number(sanitized.overtimeHours),
    };
  });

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

export async function getCheckinById(
  database: NodePgDatabase<typeof schema>,
  checkinId: number,
  actor: PublicUser
) {
  const [row] = await database
    .select({
      id: schema.workloadCheckins.id,
      employeeId: schema.workloadCheckins.employeeId,
      employeeCode: schema.employees.employeeCode,
      employeeName: schema.employees.fullName,
      departmentId: schema.employees.departmentId,
      departmentCode: schema.departments.code,
      weekStartDate: schema.workloadCheckins.weekStartDate,
      regularHours: schema.workloadCheckins.regularHours,
      overtimeHours: schema.workloadCheckins.overtimeHours,
      energyLevel: schema.workloadCheckins.energyLevel,
      note: schema.workloadCheckins.note,
      privacyLevel: schema.workloadCheckins.privacyLevel,
      createdAt: schema.workloadCheckins.createdAt,
      updatedAt: schema.workloadCheckins.updatedAt,
    })
    .from(schema.workloadCheckins)
    .innerJoin(
      schema.employees,
      eq(schema.workloadCheckins.employeeId, schema.employees.id)
    )
    .innerJoin(
      schema.departments,
      eq(schema.employees.departmentId, schema.departments.id)
    )
    .where(eq(schema.workloadCheckins.id, checkinId))
    .limit(1);

  if (!row) {
    throw new NotFoundError('Workload check-in not found.');
  }

  assertEmployeeReadScope(
    actor,
    { id: row.employeeId, departmentId: row.departmentId },
    'workload check-ins'
  );

  const sanitized = enforceWorkloadCheckinPrivacy(row, {
    employeeId: actor.employeeId,
  });
  const isAggregateRestricted =
    sanitized.privacyRedacted && actor.employeeId !== row.employeeId;

  return {
    ...sanitized,
    employeeCode: isAggregateRestricted ? null : sanitized.employeeCode,
    employeeName: isAggregateRestricted ? null : sanitized.employeeName,
    regularHours: Number(sanitized.regularHours),
    overtimeHours: Number(sanitized.overtimeHours),
  };
}

export async function createCheckin(
  database: NodePgDatabase<typeof schema>,
  rawInput: unknown,
  actor: PublicUser
) {
  if (actor.employeeId === null) {
    throw new ForbiddenError(
      'Only accounts linked to an employee profile can submit voluntary workload check-ins.'
    );
  }

  const input = createCheckinSchema.parse(rawInput);

  if (
    input.employeeId !== undefined &&
    input.employeeId !== actor.employeeId
  ) {
    throw new ForbiddenError(
      'Voluntary workload check-ins may only be submitted for yourself.'
    );
  }

  try {
    return await database.transaction(async (tx) => {
      const [employee] = await tx
        .select({
          id: schema.employees.id,
          employeeCode: schema.employees.employeeCode,
          employmentStatus: schema.employees.employmentStatus,
        })
        .from(schema.employees)
        .where(eq(schema.employees.id, actor.employeeId!))
        .limit(1);

      if (!employee) {
        throw new NotFoundError('Employee profile not found.');
      }

      if (employee.employmentStatus === 'archived') {
        throw new ConflictError(
          'Archived employees cannot submit workload check-ins.'
        );
      }

      const [existing] = await tx
        .select({ id: schema.workloadCheckins.id })
        .from(schema.workloadCheckins)
        .where(
          and(
            eq(schema.workloadCheckins.employeeId, employee.id),
            eq(schema.workloadCheckins.weekStartDate, input.weekStartDate)
          )
        )
        .limit(1);

      if (existing) {
        throw new ConflictError(
          'A workload check-in for this week has already been submitted.'
        );
      }

      const [created] = await tx
        .insert(schema.workloadCheckins)
        .values({
          employeeId: employee.id,
          weekStartDate: input.weekStartDate,
          regularHours: input.regularHours.toFixed(1),
          overtimeHours: input.overtimeHours.toFixed(1),
          energyLevel: input.energyLevel,
          note: input.note ?? null,
          privacyLevel: input.privacyLevel,
        })
        .returning();

      // CRITICAL: Never log energyLevel or note text in audit_logs
      await appendAuditLog(tx, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        entityType: 'workload_checkin',
        entityId: created.id,
        entityLabel: `${employee.employeeCode} · ${created.weekStartDate}`,
        action: 'create',
        changes: {
          employeeId: created.employeeId,
          weekStartDate: created.weekStartDate,
          privacyLevel: created.privacyLevel,
          regularHours: created.regularHours,
          overtimeHours: created.overtimeHours,
        },
      });

      return {
        ...created,
        regularHours: Number(created.regularHours),
        overtimeHours: Number(created.overtimeHours),
        privacyRedacted: false,
      };
    });
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      throw new ConflictError(
        'A workload check-in for this week has already been submitted.'
      );
    }
    throw err;
  }
}

export async function updateCheckin(
  database: NodePgDatabase<typeof schema>,
  checkinId: number,
  rawInput: unknown,
  actor: PublicUser
) {
  const input = updateCheckinSchema.parse(rawInput);

  return database.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.workloadCheckins)
      .where(eq(schema.workloadCheckins.id, checkinId))
      .for('update');

    if (!existing) {
      throw new NotFoundError('Workload check-in not found.');
    }

    if (actor.employeeId === null || actor.employeeId !== existing.employeeId) {
      throw new ForbiddenError(
        'Employees may only update their own voluntary workload check-ins.'
      );
    }

    const [employee] = await tx
      .select({
        id: schema.employees.id,
        employeeCode: schema.employees.employeeCode,
        employmentStatus: schema.employees.employmentStatus,
      })
      .from(schema.employees)
      .where(eq(schema.employees.id, existing.employeeId))
      .limit(1);

    if (!employee) {
      throw new NotFoundError('Employee profile not found.');
    }

    if (employee.employmentStatus === 'archived') {
      throw new ConflictError(
        'Archived employees cannot update workload check-ins.'
      );
    }

    const updates: Partial<typeof schema.workloadCheckins.$inferInsert> = {
      updatedAt: new Date(),
    };
    const auditChanges: Record<string, unknown> = {};

    if (input.regularHours !== undefined) {
      const nextReg = input.regularHours.toFixed(1);
      if (nextReg !== existing.regularHours) {
        updates.regularHours = nextReg;
        auditChanges.regularHours = {
          before: existing.regularHours,
          after: nextReg,
        };
      }
    }
    if (input.overtimeHours !== undefined) {
      const nextOt = input.overtimeHours.toFixed(1);
      if (nextOt !== existing.overtimeHours) {
        updates.overtimeHours = nextOt;
        auditChanges.overtimeHours = {
          before: existing.overtimeHours,
          after: nextOt,
        };
      }
    }
    if (
      input.privacyLevel !== undefined &&
      input.privacyLevel !== existing.privacyLevel
    ) {
      updates.privacyLevel = input.privacyLevel;
      auditChanges.privacyLevel = {
        before: existing.privacyLevel,
        after: input.privacyLevel,
      };
    }
    if (
      input.energyLevel !== undefined &&
      input.energyLevel !== existing.energyLevel
    ) {
      updates.energyLevel = input.energyLevel;
      // Record boolean flag only — NEVER log actual energyLevel value
      auditChanges.energyUpdated = true;
    }
    if (input.note !== undefined && input.note !== existing.note) {
      updates.note = input.note;
      // Record boolean flag only — NEVER log note text
      auditChanges.noteUpdated = true;
    }

    if (Object.keys(auditChanges).length === 0) {
      return {
        ...existing,
        regularHours: Number(existing.regularHours),
        overtimeHours: Number(existing.overtimeHours),
        privacyRedacted: false,
      };
    }

    const [updated] = await tx
      .update(schema.workloadCheckins)
      .set(updates)
      .where(eq(schema.workloadCheckins.id, checkinId))
      .returning();

    await appendAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      entityType: 'workload_checkin',
      entityId: updated.id,
      entityLabel: `${employee.employeeCode} · ${updated.weekStartDate}`,
      action: 'update',
      changes: auditChanges,
    });

    return {
      ...updated,
      regularHours: Number(updated.regularHours),
      overtimeHours: Number(updated.overtimeHours),
      privacyRedacted: false,
    };
  });
}

// ============================================================================
// 3. Manager Follow-ups
// ============================================================================

export async function listFollowups(
  database: NodePgDatabase<typeof schema>,
  rawQuery: unknown,
  actor: PublicUser
) {
  const query = listFollowupsQuerySchema.parse(rawQuery);
  const conditions: SQL[] = [];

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
        'Managers may only view workload follow-ups within their assigned department.'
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
        'Employees may only view their own workload follow-up summary.'
      );
    }
    conditions.push(eq(schema.workloadFollowups.employeeId, actor.employeeId));
  } else if (query.departmentId !== undefined) {
    conditions.push(eq(schema.employees.departmentId, query.departmentId));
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
          'Managers may only view follow-ups for employees in their assigned department.'
        );
      }
    }
    conditions.push(eq(schema.workloadFollowups.employeeId, query.employeeId));
  }

  if (query.status) {
    conditions.push(eq(schema.workloadFollowups.status, query.status));
  }
  if (query.actionType) {
    conditions.push(eq(schema.workloadFollowups.actionType, query.actionType));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

  const [{ totalItems }] = await database
    .select({ totalItems: sql<number>`count(*)::int` })
    .from(schema.workloadFollowups)
    .innerJoin(
      schema.employees,
      eq(schema.workloadFollowups.employeeId, schema.employees.id)
    )
    .where(whereClause);

  const offset = (query.page - 1) * query.pageSize;
  const rows = await database
    .select({
      id: schema.workloadFollowups.id,
      employeeId: schema.workloadFollowups.employeeId,
      employeeCode: schema.employees.employeeCode,
      employeeName: schema.employees.fullName,
      departmentId: schema.employees.departmentId,
      departmentCode: schema.departments.code,
      managerUserId: schema.workloadFollowups.managerUserId,
      actionType: schema.workloadFollowups.actionType,
      notes: schema.workloadFollowups.notes,
      status: schema.workloadFollowups.status,
      resolvedAt: schema.workloadFollowups.resolvedAt,
      createdAt: schema.workloadFollowups.createdAt,
      updatedAt: schema.workloadFollowups.updatedAt,
    })
    .from(schema.workloadFollowups)
    .innerJoin(
      schema.employees,
      eq(schema.workloadFollowups.employeeId, schema.employees.id)
    )
    .innerJoin(
      schema.departments,
      eq(schema.employees.departmentId, schema.departments.id)
    )
    .where(whereClause)
    .orderBy(
      desc(schema.workloadFollowups.createdAt),
      asc(schema.workloadFollowups.id)
    )
    .limit(query.pageSize)
    .offset(offset);

  // Employees must NOT see internal manager-only notes or managerUserId
  const items = rows.map((row) =>
    actor.role === 'employee'
      ? {
          id: row.id,
          employeeId: row.employeeId,
          employeeCode: row.employeeCode,
          employeeName: row.employeeName,
          departmentId: row.departmentId,
          departmentCode: row.departmentCode,
          actionType: row.actionType,
          status: row.status,
          resolvedAt: row.resolvedAt,
          createdAt: row.createdAt,
          updatedAt: row.updatedAt,
        }
      : row
  );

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

export async function createFollowup(
  database: NodePgDatabase<typeof schema>,
  rawInput: unknown,
  actor: PublicUser
) {
  if (actor.role === 'employee') {
    throw new ForbiddenError(
      'Employees cannot create manager workload follow-ups.'
    );
  }

  const input = createFollowupSchema.parse(rawInput);

  return database.transaction(async (tx) => {
    const [employee] = await tx
      .select({
        id: schema.employees.id,
        employeeCode: schema.employees.employeeCode,
        departmentId: schema.employees.departmentId,
        employmentStatus: schema.employees.employmentStatus,
      })
      .from(schema.employees)
      .where(eq(schema.employees.id, input.employeeId))
      .limit(1);

    if (!employee) {
      throw new NotFoundError('Target employee record not found.');
    }

    assertManagerOrAdminDeptScope(
      actor,
      employee.departmentId,
      'workload follow-ups'
    );

    if (employee.employmentStatus === 'archived') {
      throw new ConflictError(
        'Cannot create workload follow-ups for an archived employee.'
      );
    }

    const now = new Date();
    const [created] = await tx
      .insert(schema.workloadFollowups)
      .values({
        employeeId: employee.id,
        managerUserId: actor.id,
        actionType: input.actionType,
        notes: input.notes,
        status: input.status,
        resolvedAt: input.status === 'completed' ? now : null,
      })
      .returning();

    await appendAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      entityType: 'workload_followup',
      entityId: created.id,
      entityLabel: `${employee.employeeCode} · ${created.actionType}`,
      action: 'create',
      changes: {
        employeeId: created.employeeId,
        actionType: created.actionType,
        status: created.status,
      },
    });

    return created;
  });
}

export async function updateFollowup(
  database: NodePgDatabase<typeof schema>,
  followupId: number,
  rawInput: unknown,
  actor: PublicUser
) {
  if (actor.role === 'employee') {
    throw new ForbiddenError(
      'Employees cannot modify manager workload follow-ups.'
    );
  }

  const input = updateFollowupSchema.parse(rawInput);

  return database.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.workloadFollowups)
      .where(eq(schema.workloadFollowups.id, followupId))
      .for('update');

    if (!existing) {
      throw new NotFoundError('Workload follow-up not found.');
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

    assertManagerOrAdminDeptScope(
      actor,
      employee.departmentId,
      'workload follow-ups'
    );

    if (employee.employmentStatus === 'archived') {
      throw new ConflictError(
        'Cannot update workload follow-ups for an archived employee.'
      );
    }

    const now = new Date();
    const updates: Partial<typeof schema.workloadFollowups.$inferInsert> = {
      updatedAt: now,
    };
    const changes: Record<string, unknown> = {};

    if (
      input.actionType !== undefined &&
      input.actionType !== existing.actionType
    ) {
      updates.actionType = input.actionType;
      changes.actionType = {
        before: existing.actionType,
        after: input.actionType,
      };
    }
    if (input.notes !== undefined && input.notes !== existing.notes) {
      updates.notes = input.notes;
      changes.notesUpdated = true;
    }
    if (input.status !== undefined && input.status !== existing.status) {
      updates.status = input.status;
      updates.resolvedAt = input.status === 'completed' ? now : null;
      changes.status = { before: existing.status, after: input.status };
    }

    if (Object.keys(changes).length === 0) {
      return existing;
    }

    const [updated] = await tx
      .update(schema.workloadFollowups)
      .set(updates)
      .where(eq(schema.workloadFollowups.id, followupId))
      .returning();

    await appendAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      entityType: 'workload_followup',
      entityId: updated.id,
      entityLabel: `${employee.employeeCode} · ${updated.actionType}`,
      action: 'update',
      changes,
    });

    return updated;
  });
}
