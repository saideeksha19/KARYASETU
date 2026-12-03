import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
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
  createRecognitionSchema,
  listRecognitionsQuerySchema,
  moderateRecognitionSchema,
  updateRecognitionSchema,
} from '../validation/recognitions.ts';

function escapeLikePattern(term: string): string {
  return term.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

interface RawRecognitionRow {
  id: number;
  recipientEmployeeId: number;
  recipientEmployeeCode: string;
  recipientName: string;
  recipientDepartmentId: number;
  recipientDepartmentCode: string;
  recipientDepartmentName: string;
  recipientEmploymentStatus: 'active' | 'on_leave' | 'archived';
  nominatorUserId: number | null;
  nominatorName: string | null;
  category:
    | 'delivery_impact'
    | 'technical_craft'
    | 'collaboration'
    | 'mentorship'
    | 'innovation';
  title: string;
  message: string;
  relatedGoalId: number | null;
  relatedGoalTitle: string | null;
  relatedTaskId: number | null;
  relatedTaskTitle: string | null;
  moderationStatus: 'approved' | 'flagged' | 'hidden';
  moderatedByUserId: number | null;
  moderationReason: string | null;
  moderatedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

function sanitizeRecognitionForActor(
  row: RawRecognitionRow,
  actor: PublicUser,
  moderatorNameById: Map<number, string>
) {
  const base = {
    id: row.id,
    recipientEmployeeId: row.recipientEmployeeId,
    recipientEmployeeCode: row.recipientEmployeeCode,
    recipientName: row.recipientName,
    departmentId: row.recipientDepartmentId,
    departmentCode: row.recipientDepartmentCode,
    departmentName: row.recipientDepartmentName,
    nominatorUserId: row.nominatorUserId,
    nominatorName: row.nominatorName,
    category: row.category,
    title: row.title,
    message: row.message,
    relatedGoalId: row.relatedGoalId,
    relatedGoalTitle: row.relatedGoalTitle,
    relatedTaskId: row.relatedTaskId,
    relatedTaskTitle: row.relatedTaskTitle,
    moderationStatus: row.moderationStatus,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };

  if (actor.role === 'admin') {
    return {
      ...base,
      moderatedByUserId: row.moderatedByUserId,
      moderatedByName:
        row.moderatedByUserId !== null
          ? (moderatorNameById.get(row.moderatedByUserId) ?? null)
          : null,
      moderationReason: row.moderationReason,
      moderatedAt: row.moderatedAt,
    };
  }

  // Non-admins never see internal moderation details
  return base;
}

export async function listRecognitions(
  database: NodePgDatabase<typeof schema>,
  rawQuery: unknown,
  actor: PublicUser
) {
  const query = listRecognitionsQuerySchema.parse(rawQuery);
  const conditions: SQL[] = [];

  if (query.includeArchived && actor.role !== 'admin') {
    throw new ForbiddenError(
      'Only administrators may include archived employees in recognition listings.'
    );
  }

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
        'Managers may only view recognitions within their assigned department.'
      );
    }
    if (
      query.moderationStatus !== undefined &&
      query.moderationStatus !== 'approved'
    ) {
      throw new ForbiddenError(
        'Only administrators may view flagged or hidden recognitions.'
      );
    }
    conditions.push(eq(schema.employees.departmentId, actor.departmentId));
    conditions.push(eq(schema.recognitions.moderationStatus, 'approved'));
    conditions.push(ne(schema.employees.employmentStatus, 'archived'));
  } else if (actor.role === 'employee') {
    if (
      query.employeeId !== undefined &&
      (actor.employeeId === null || query.employeeId !== actor.employeeId)
    ) {
      throw new ForbiddenError(
        'Employees may only view their own approved recognitions.'
      );
    }
    if (
      query.departmentId !== undefined &&
      actor.departmentId !== null &&
      query.departmentId !== actor.departmentId
    ) {
      throw new ForbiddenError(
        'Employees may not query recognitions across departments.'
      );
    }
    if (
      query.moderationStatus !== undefined &&
      query.moderationStatus !== 'approved'
    ) {
      throw new ForbiddenError(
        'Employees may only view approved recognitions.'
      );
    }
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
    conditions.push(eq(schema.recognitions.recipientEmployeeId, actor.employeeId));
    conditions.push(eq(schema.recognitions.moderationStatus, 'approved'));
    conditions.push(ne(schema.employees.employmentStatus, 'archived'));
  } else {
    // Admin scope
    if (query.departmentId !== undefined) {
      conditions.push(eq(schema.employees.departmentId, query.departmentId));
    }
    if (query.moderationStatus !== undefined) {
      conditions.push(
        eq(schema.recognitions.moderationStatus, query.moderationStatus)
      );
    }
    if (!query.includeArchived) {
      conditions.push(ne(schema.employees.employmentStatus, 'archived'));
    }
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
          'Managers may only view recognitions for employees in their assigned department.'
        );
      }
    }
    conditions.push(
      eq(schema.recognitions.recipientEmployeeId, query.employeeId)
    );
  }

  if (query.category) {
    conditions.push(eq(schema.recognitions.category, query.category));
  }
  if (query.fromDate) {
    conditions.push(
      gte(schema.recognitions.createdAt, new Date(`${query.fromDate}T00:00:00.000Z`))
    );
  }
  if (query.toDate) {
    conditions.push(
      lte(schema.recognitions.createdAt, new Date(`${query.toDate}T23:59:59.999Z`))
    );
  }
  if (query.search && query.search.length > 0) {
    const pattern = `%${escapeLikePattern(query.search)}%`;
    conditions.push(
      or(
        ilike(schema.recognitions.title, pattern),
        ilike(schema.recognitions.message, pattern),
        ilike(schema.employees.fullName, pattern),
        ilike(schema.employees.employeeCode, pattern)
      )!
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const dir = query.sortOrder === 'desc' ? desc : asc;
  const orderByCol = (() => {
    switch (query.sortBy) {
      case 'updatedAt':
        return dir(schema.recognitions.updatedAt);
      case 'title':
        return dir(schema.recognitions.title);
      case 'category':
        return dir(schema.recognitions.category);
      case 'moderationStatus':
        return dir(schema.recognitions.moderationStatus);
      case 'createdAt':
      default:
        return dir(schema.recognitions.createdAt);
    }
  })();

  const [{ totalItems }] = await database
    .select({ totalItems: sql<number>`count(*)::int` })
    .from(schema.recognitions)
    .innerJoin(
      schema.employees,
      eq(schema.recognitions.recipientEmployeeId, schema.employees.id)
    )
    .where(whereClause);

  const offset = (query.page - 1) * query.pageSize;
  const rows: RawRecognitionRow[] = await database
    .select({
      id: schema.recognitions.id,
      recipientEmployeeId: schema.recognitions.recipientEmployeeId,
      recipientEmployeeCode: schema.employees.employeeCode,
      recipientName: schema.employees.fullName,
      recipientDepartmentId: schema.employees.departmentId,
      recipientDepartmentCode: schema.departments.code,
      recipientDepartmentName: schema.departments.name,
      recipientEmploymentStatus: schema.employees.employmentStatus,
      nominatorUserId: schema.recognitions.nominatorUserId,
      nominatorName: schema.users.fullName,
      category: schema.recognitions.category,
      title: schema.recognitions.title,
      message: schema.recognitions.message,
      relatedGoalId: schema.recognitions.relatedGoalId,
      relatedGoalTitle: schema.developmentGoals.title,
      relatedTaskId: schema.recognitions.relatedTaskId,
      relatedTaskTitle: schema.workloadTasks.title,
      moderationStatus: schema.recognitions.moderationStatus,
      moderatedByUserId: schema.recognitions.moderatedByUserId,
      moderationReason: schema.recognitions.moderationReason,
      moderatedAt: schema.recognitions.moderatedAt,
      createdAt: schema.recognitions.createdAt,
      updatedAt: schema.recognitions.updatedAt,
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
    .leftJoin(
      schema.users,
      eq(schema.recognitions.nominatorUserId, schema.users.id)
    )
    .leftJoin(
      schema.developmentGoals,
      eq(schema.recognitions.relatedGoalId, schema.developmentGoals.id)
    )
    .leftJoin(
      schema.workloadTasks,
      eq(schema.recognitions.relatedTaskId, schema.workloadTasks.id)
    )
    .where(whereClause)
    .orderBy(orderByCol, asc(schema.recognitions.id))
    .limit(query.pageSize)
    .offset(offset);

  const moderatorNameById = new Map<number, string>();
  if (actor.role === 'admin') {
    const modIds = Array.from(
      new Set(
        rows
          .map((r) => r.moderatedByUserId)
          .filter((id): id is number => id !== null)
      )
    );
    if (modIds.length > 0) {
      const moderators = await database
        .select({ id: schema.users.id, fullName: schema.users.fullName })
        .from(schema.users)
        .where(inArray(schema.users.id, modIds));
      for (const m of moderators) {
        moderatorNameById.set(m.id, m.fullName);
      }
    }
  }

  const items = rows.map((r) =>
    sanitizeRecognitionForActor(r, actor, moderatorNameById)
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

export async function getRecognitionById(
  database: NodePgDatabase<typeof schema>,
  recognitionId: number,
  actor: PublicUser
) {
  const [row]: RawRecognitionRow[] = await database
    .select({
      id: schema.recognitions.id,
      recipientEmployeeId: schema.recognitions.recipientEmployeeId,
      recipientEmployeeCode: schema.employees.employeeCode,
      recipientName: schema.employees.fullName,
      recipientDepartmentId: schema.employees.departmentId,
      recipientDepartmentCode: schema.departments.code,
      recipientDepartmentName: schema.departments.name,
      recipientEmploymentStatus: schema.employees.employmentStatus,
      nominatorUserId: schema.recognitions.nominatorUserId,
      nominatorName: schema.users.fullName,
      category: schema.recognitions.category,
      title: schema.recognitions.title,
      message: schema.recognitions.message,
      relatedGoalId: schema.recognitions.relatedGoalId,
      relatedGoalTitle: schema.developmentGoals.title,
      relatedTaskId: schema.recognitions.relatedTaskId,
      relatedTaskTitle: schema.workloadTasks.title,
      moderationStatus: schema.recognitions.moderationStatus,
      moderatedByUserId: schema.recognitions.moderatedByUserId,
      moderationReason: schema.recognitions.moderationReason,
      moderatedAt: schema.recognitions.moderatedAt,
      createdAt: schema.recognitions.createdAt,
      updatedAt: schema.recognitions.updatedAt,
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
    .leftJoin(
      schema.users,
      eq(schema.recognitions.nominatorUserId, schema.users.id)
    )
    .leftJoin(
      schema.developmentGoals,
      eq(schema.recognitions.relatedGoalId, schema.developmentGoals.id)
    )
    .leftJoin(
      schema.workloadTasks,
      eq(schema.recognitions.relatedTaskId, schema.workloadTasks.id)
    )
    .where(eq(schema.recognitions.id, recognitionId))
    .limit(1);

  if (!row) {
    throw new NotFoundError('Recognition record not found.');
  }

  if (actor.role === 'employee') {
    if (
      actor.employeeId === null ||
      row.recipientEmployeeId !== actor.employeeId
    ) {
      throw new ForbiddenError(
        'Employees may only view their own approved recognitions.'
      );
    }
    if (row.moderationStatus !== 'approved') {
      throw new ForbiddenError(
        'This recognition is not visible for viewing.'
      );
    }
    if (row.recipientEmploymentStatus === 'archived') {
      throw new ForbiddenError(
        'Recognitions for archived employees are restricted to administrators.'
      );
    }
  } else if (actor.role === 'manager') {
    if (
      actor.departmentId === null ||
      row.recipientDepartmentId !== actor.departmentId
    ) {
      throw new ForbiddenError(
        'Managers may only view recognitions within their assigned department.'
      );
    }
    if (row.moderationStatus !== 'approved') {
      throw new ForbiddenError(
        'Only administrators may view flagged or hidden recognitions.'
      );
    }
    if (row.recipientEmploymentStatus === 'archived') {
      throw new ForbiddenError(
        'Recognitions for archived employees are restricted to administrators.'
      );
    }
  }

  const moderatorNameById = new Map<number, string>();
  if (actor.role === 'admin' && row.moderatedByUserId !== null) {
    const [modUser] = await database
      .select({ id: schema.users.id, fullName: schema.users.fullName })
      .from(schema.users)
      .where(eq(schema.users.id, row.moderatedByUserId))
      .limit(1);
    if (modUser) {
      moderatorNameById.set(modUser.id, modUser.fullName);
    }
  }

  return sanitizeRecognitionForActor(row, actor, moderatorNameById);
}

export async function createRecognition(
  database: NodePgDatabase<typeof schema>,
  rawInput: unknown,
  actor: PublicUser
) {
  if (actor.role === 'employee') {
    throw new ForbiddenError(
      'Employees do not have permission to create recognitions.'
    );
  }

  const input = createRecognitionSchema.parse(rawInput);

  return database.transaction(async (tx) => {
    const [recipient] = await tx
      .select({
        id: schema.employees.id,
        employeeCode: schema.employees.employeeCode,
        fullName: schema.employees.fullName,
        departmentId: schema.employees.departmentId,
        employmentStatus: schema.employees.employmentStatus,
      })
      .from(schema.employees)
      .where(eq(schema.employees.id, input.recipientEmployeeId))
      .limit(1);

    if (!recipient) {
      throw new NotFoundError('Recipient employee record not found.');
    }

    if (actor.role === 'manager') {
      if (
        actor.departmentId === null ||
        recipient.departmentId !== actor.departmentId
      ) {
        throw new ForbiddenError(
          'Managers may only create recognitions for employees within their assigned department.'
        );
      }
    }

    if (recipient.employmentStatus === 'archived') {
      throw new ConflictError(
        'Cannot create recognitions for an archived employee.'
      );
    }

    if (input.relatedTaskId !== undefined && input.relatedTaskId !== null) {
      const [task] = await tx
        .select({
          id: schema.workloadTasks.id,
          employeeId: schema.workloadTasks.employeeId,
        })
        .from(schema.workloadTasks)
        .where(eq(schema.workloadTasks.id, input.relatedTaskId))
        .limit(1);

      if (!task) {
        throw new NotFoundError('Linked workload task not found.');
      }
      if (task.employeeId !== recipient.id) {
        throw new BadRequestError(
          'Linked workload task must belong to the recognition recipient.'
        );
      }
    }

    if (input.relatedGoalId !== undefined && input.relatedGoalId !== null) {
      const [goal] = await tx
        .select({
          id: schema.developmentGoals.id,
          employeeId: schema.developmentGoals.employeeId,
        })
        .from(schema.developmentGoals)
        .where(eq(schema.developmentGoals.id, input.relatedGoalId))
        .limit(1);

      if (!goal) {
        throw new NotFoundError('Linked development goal not found.');
      }
      if (goal.employeeId !== recipient.id) {
        throw new BadRequestError(
          'Linked development goal must belong to the recognition recipient.'
        );
      }
    }

    const [created] = await tx
      .insert(schema.recognitions)
      .values({
        recipientEmployeeId: recipient.id,
        nominatorUserId: actor.id,
        category: input.category,
        title: input.title,
        message: input.message,
        relatedGoalId: input.relatedGoalId ?? null,
        relatedTaskId: input.relatedTaskId ?? null,
        moderationStatus: 'approved',
      })
      .returning();

    await appendAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      entityType: 'recognition',
      entityId: created.id,
      entityLabel: `${recipient.employeeCode} · ${created.title}`,
      action: 'create',
      changes: {
        recipientEmployeeId: created.recipientEmployeeId,
        category: created.category,
        title: created.title,
        relatedGoalId: created.relatedGoalId,
        relatedTaskId: created.relatedTaskId,
        moderationStatus: created.moderationStatus,
      },
    });

    if (actor.role === 'admin') {
      return created;
    }

    return {
      id: created.id,
      recipientEmployeeId: created.recipientEmployeeId,
      nominatorUserId: created.nominatorUserId,
      category: created.category,
      title: created.title,
      message: created.message,
      relatedGoalId: created.relatedGoalId,
      relatedTaskId: created.relatedTaskId,
      moderationStatus: created.moderationStatus,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
    };
  });
}

export async function updateRecognition(
  database: NodePgDatabase<typeof schema>,
  recognitionId: number,
  rawInput: unknown,
  actor: PublicUser
) {
  if (actor.role === 'employee') {
    throw new ForbiddenError(
      'Employees do not have permission to update recognitions.'
    );
  }

  const input = updateRecognitionSchema.parse(rawInput);

  return database.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.recognitions)
      .where(eq(schema.recognitions.id, recognitionId))
      .for('update');

    if (!existing) {
      throw new NotFoundError('Recognition record not found.');
    }

    const [recipient] = await tx
      .select({
        id: schema.employees.id,
        employeeCode: schema.employees.employeeCode,
        departmentId: schema.employees.departmentId,
        employmentStatus: schema.employees.employmentStatus,
      })
      .from(schema.employees)
      .where(eq(schema.employees.id, existing.recipientEmployeeId))
      .limit(1);

    if (!recipient) {
      throw new NotFoundError('Recipient employee record not found.');
    }

    if (actor.role === 'manager') {
      if (
        actor.departmentId === null ||
        recipient.departmentId !== actor.departmentId
      ) {
        throw new ForbiddenError(
          'Managers may only update recognitions within their assigned department.'
        );
      }
      if (existing.moderationStatus !== 'approved') {
        throw new ForbiddenError(
          'Managers cannot edit flagged or hidden recognitions.'
        );
      }
    }

    if (recipient.employmentStatus === 'archived') {
      throw new ConflictError(
        'Cannot update recognitions for an archived employee.'
      );
    }

    if (input.relatedTaskId !== undefined && input.relatedTaskId !== null) {
      const [task] = await tx
        .select({
          id: schema.workloadTasks.id,
          employeeId: schema.workloadTasks.employeeId,
        })
        .from(schema.workloadTasks)
        .where(eq(schema.workloadTasks.id, input.relatedTaskId))
        .limit(1);

      if (!task) {
        throw new NotFoundError('Linked workload task not found.');
      }
      if (task.employeeId !== recipient.id) {
        throw new BadRequestError(
          'Linked workload task must belong to the recognition recipient.'
        );
      }
    }

    if (input.relatedGoalId !== undefined && input.relatedGoalId !== null) {
      const [goal] = await tx
        .select({
          id: schema.developmentGoals.id,
          employeeId: schema.developmentGoals.employeeId,
        })
        .from(schema.developmentGoals)
        .where(eq(schema.developmentGoals.id, input.relatedGoalId))
        .limit(1);

      if (!goal) {
        throw new NotFoundError('Linked development goal not found.');
      }
      if (goal.employeeId !== recipient.id) {
        throw new BadRequestError(
          'Linked development goal must belong to the recognition recipient.'
        );
      }
    }

    const updates: Partial<typeof schema.recognitions.$inferInsert> = {
      updatedAt: new Date(),
    };
    const changes: Record<string, { before: unknown; after: unknown }> = {};

    if (input.category !== undefined && input.category !== existing.category) {
      updates.category = input.category;
      changes.category = { before: existing.category, after: input.category };
    }
    if (input.title !== undefined && input.title !== existing.title) {
      updates.title = input.title;
      changes.title = { before: existing.title, after: input.title };
    }
    if (input.message !== undefined && input.message !== existing.message) {
      updates.message = input.message;
      changes.message = { before: existing.message, after: input.message };
    }
    if (
      input.relatedGoalId !== undefined &&
      input.relatedGoalId !== existing.relatedGoalId
    ) {
      updates.relatedGoalId = input.relatedGoalId;
      changes.relatedGoalId = {
        before: existing.relatedGoalId,
        after: input.relatedGoalId,
      };
    }
    if (
      input.relatedTaskId !== undefined &&
      input.relatedTaskId !== existing.relatedTaskId
    ) {
      updates.relatedTaskId = input.relatedTaskId;
      changes.relatedTaskId = {
        before: existing.relatedTaskId,
        after: input.relatedTaskId,
      };
    }

    let finalRecord = existing;
    if (Object.keys(changes).length > 0) {
      const [updated] = await tx
        .update(schema.recognitions)
        .set(updates)
        .where(eq(schema.recognitions.id, recognitionId))
        .returning();
      finalRecord = updated;

      await appendAuditLog(tx, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        entityType: 'recognition',
        entityId: finalRecord.id,
        entityLabel: `${recipient.employeeCode} · ${finalRecord.title}`,
        action: 'update',
        changes,
      });
    }

    if (actor.role === 'admin') {
      return finalRecord;
    }

    return {
      id: finalRecord.id,
      recipientEmployeeId: finalRecord.recipientEmployeeId,
      nominatorUserId: finalRecord.nominatorUserId,
      category: finalRecord.category,
      title: finalRecord.title,
      message: finalRecord.message,
      relatedGoalId: finalRecord.relatedGoalId,
      relatedTaskId: finalRecord.relatedTaskId,
      moderationStatus: finalRecord.moderationStatus,
      createdAt: finalRecord.createdAt,
      updatedAt: finalRecord.updatedAt,
    };
  });
}

export async function moderateRecognition(
  database: NodePgDatabase<typeof schema>,
  recognitionId: number,
  rawInput: unknown,
  actor: PublicUser
) {
  if (actor.role !== 'admin') {
    throw new ForbiddenError(
      'Only administrators have permission to moderate recognitions.'
    );
  }

  const input = moderateRecognitionSchema.parse(rawInput);

  return database.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.recognitions)
      .where(eq(schema.recognitions.id, recognitionId))
      .for('update');

    if (!existing) {
      throw new NotFoundError('Recognition record not found.');
    }

    if (existing.moderationStatus === input.moderationStatus) {
      throw new ConflictError(
        `Recognition is already marked as ${input.moderationStatus}.`
      );
    }

    const [recipient] = await tx
      .select({
        employeeCode: schema.employees.employeeCode,
      })
      .from(schema.employees)
      .where(eq(schema.employees.id, existing.recipientEmployeeId))
      .limit(1);

    const now = new Date();
    const nextReason =
      input.moderationStatus === 'approved'
        ? (input.moderationReason ?? null)
        : input.moderationReason!.trim();

    const [updated] = await tx
      .update(schema.recognitions)
      .set({
        moderationStatus: input.moderationStatus,
        moderationReason: nextReason,
        moderatedByUserId: actor.id,
        moderatedAt: now,
        updatedAt: now,
      })
      .where(eq(schema.recognitions.id, recognitionId))
      .returning();

    await appendAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      entityType: 'recognition',
      entityId: updated.id,
      entityLabel: `${recipient?.employeeCode ?? existing.recipientEmployeeId} · ${updated.title}`,
      action: 'moderate',
      changes: {
        moderationStatus: {
          before: existing.moderationStatus,
          after: updated.moderationStatus,
        },
        moderationReason: updated.moderationReason,
        moderatedAt: now.toISOString(),
      },
    });

    return updated;
  });
}
