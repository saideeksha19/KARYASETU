import {
  and,
  asc,
  desc,
  eq,
  ilike,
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
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../utils/errors.ts';
import {
  assignEmployeeSkillSchema,
  createDepartmentSkillTargetSchema,
  createSkillSchema,
  listSkillsQuerySchema,
  updateDepartmentSkillTargetSchema,
  updateEmployeeSkillSchema,
  updateSkillSchema,
} from '../validation/skills.ts';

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

function assertEmployeeSkillReadPermission(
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
        'Managers may only access skill records for employees in their assigned department.'
      );
    }
    return;
  }
  if (actor.employeeId === null || actor.employeeId !== employee.id) {
    throw new ForbiddenError(
      'Employees may only access their own skill records.'
    );
  }
}

function assertEmployeeSkillWritePermission(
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
        'Managers may only manage skill assignments within their assigned department.'
      );
    }
    return;
  }
  if (actor.employeeId === null || actor.employeeId !== employee.id) {
    throw new ForbiddenError(
      'Employees may only manage their own skill assignments.'
    );
  }
}

// ============================================================================
// Skills Catalogue
// ============================================================================

export async function listSkills(
  database: NodePgDatabase<typeof schema>,
  rawQuery: unknown
) {
  const query = listSkillsQuerySchema.parse(rawQuery);
  const conditions: SQL[] = [];

  if (query.search && query.search.length > 0) {
    const pattern = `%${escapeLikePattern(query.search)}%`;
    conditions.push(
      or(
        ilike(schema.skillsCatalog.name, pattern),
        ilike(schema.skillsCatalog.description, pattern)
      )!
    );
  }

  if (query.category) {
    conditions.push(eq(schema.skillsCatalog.category, query.category));
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const dir = query.sortOrder === 'desc' ? desc : asc;
  const orderByCol =
    query.sortBy === 'category'
      ? dir(schema.skillsCatalog.category)
      : query.sortBy === 'createdAt'
        ? dir(schema.skillsCatalog.createdAt)
        : dir(schema.skillsCatalog.name);

  const [{ totalItems }] = await database
    .select({ totalItems: sql<number>`count(*)::int` })
    .from(schema.skillsCatalog)
    .where(whereClause);

  const offset = (query.page - 1) * query.pageSize;
  const rows = await database
    .select({
      id: schema.skillsCatalog.id,
      name: schema.skillsCatalog.name,
      category: schema.skillsCatalog.category,
      description: schema.skillsCatalog.description,
      createdAt: schema.skillsCatalog.createdAt,
      updatedAt: schema.skillsCatalog.updatedAt,
      activeEmployeeCount: sql<number>`count(${schema.employees.id}) filter (where ${schema.employees.employmentStatus} != 'archived')::int`,
      averageProficiency: sql<number>`coalesce(round(avg(${schema.employeeSkills.proficiencyLevel}) filter (where ${schema.employees.employmentStatus} != 'archived'), 2), 0)::float`,
    })
    .from(schema.skillsCatalog)
    .leftJoin(
      schema.employeeSkills,
      eq(schema.employeeSkills.skillId, schema.skillsCatalog.id)
    )
    .leftJoin(
      schema.employees,
      eq(schema.employeeSkills.employeeId, schema.employees.id)
    )
    .where(whereClause)
    .groupBy(schema.skillsCatalog.id)
    .orderBy(orderByCol, asc(schema.skillsCatalog.id))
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

export async function getSkillById(
  database: NodePgDatabase<typeof schema>,
  skillId: number,
  actor: PublicUser
) {
  const [skill] = await database
    .select()
    .from(schema.skillsCatalog)
    .where(eq(schema.skillsCatalog.id, skillId))
    .limit(1);

  if (!skill) {
    throw new NotFoundError('Skill not found in catalogue.');
  }

  const assignmentConditions: SQL[] = [
    eq(schema.employeeSkills.skillId, skillId),
    ne(schema.employees.employmentStatus, 'archived'),
  ];

  if (actor.role === 'manager') {
    if (actor.departmentId === null) {
      throw new ForbiddenError(
        'Manager account has no assigned department scope.'
      );
    }
    assignmentConditions.push(
      eq(schema.employees.departmentId, actor.departmentId)
    );
  } else if (actor.role === 'employee') {
    if (actor.employeeId === null) {
      return { skill, assignments: [], departmentTargets: [] };
    }
    assignmentConditions.push(eq(schema.employees.id, actor.employeeId));
  }

  const assignments = await database
    .select({
      employeeId: schema.employees.id,
      employeeCode: schema.employees.employeeCode,
      fullName: schema.employees.fullName,
      designation: schema.employees.designation,
      departmentId: schema.departments.id,
      departmentName: schema.departments.name,
      departmentCode: schema.departments.code,
      proficiencyLevel: schema.employeeSkills.proficiencyLevel,
      yearsExperience: schema.employeeSkills.yearsExperience,
    })
    .from(schema.employeeSkills)
    .innerJoin(
      schema.employees,
      eq(schema.employeeSkills.employeeId, schema.employees.id)
    )
    .innerJoin(
      schema.departments,
      eq(schema.employees.departmentId, schema.departments.id)
    )
    .where(and(...assignmentConditions))
    .orderBy(desc(schema.employeeSkills.proficiencyLevel), asc(schema.employees.fullName));

  const targetConditions: SQL[] = [
    eq(schema.departmentSkillTargets.skillId, skillId),
  ];
  if (actor.role !== 'admin' && actor.departmentId !== null) {
    targetConditions.push(
      eq(schema.departmentSkillTargets.departmentId, actor.departmentId)
    );
  } else if (actor.role !== 'admin' && actor.departmentId === null) {
    targetConditions.push(sql`false`);
  }

  const departmentTargets = await database
    .select({
      id: schema.departmentSkillTargets.id,
      departmentId: schema.departments.id,
      departmentName: schema.departments.name,
      departmentCode: schema.departments.code,
      targetProficiency: schema.departmentSkillTargets.targetProficiency,
      targetCoveragePct: schema.departmentSkillTargets.targetCoveragePct,
    })
    .from(schema.departmentSkillTargets)
    .innerJoin(
      schema.departments,
      eq(schema.departmentSkillTargets.departmentId, schema.departments.id)
    )
    .where(and(...targetConditions))
    .orderBy(asc(schema.departments.name));

  return {
    skill,
    assignments,
    departmentTargets,
  };
}

export async function createSkill(
  database: NodePgDatabase<typeof schema>,
  rawInput: unknown,
  actor: PublicUser
) {
  const input = createSkillSchema.parse(rawInput);

  try {
    return await database.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: schema.skillsCatalog.id })
        .from(schema.skillsCatalog)
        .where(ilike(schema.skillsCatalog.name, input.name))
        .limit(1);

      if (existing) {
        throw new ConflictError(
          'A skill with this name already exists in the catalogue.'
        );
      }

      const [created] = await tx
        .insert(schema.skillsCatalog)
        .values({
          name: input.name,
          category: input.category,
          description: input.description,
        })
        .returning();

      await appendAuditLog(tx, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        entityType: 'skill',
        entityId: created.id,
        entityLabel: `${created.name} (${created.category})`,
        action: 'create',
        changes: {
          name: created.name,
          category: created.category,
          description: created.description,
        },
      });

      return created;
    });
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      throw new ConflictError(
        'A skill with this name already exists in the catalogue.'
      );
    }
    throw err;
  }
}

export async function updateSkill(
  database: NodePgDatabase<typeof schema>,
  skillId: number,
  rawInput: unknown,
  actor: PublicUser
) {
  const input = updateSkillSchema.parse(rawInput);

  try {
    return await database.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(schema.skillsCatalog)
        .where(eq(schema.skillsCatalog.id, skillId))
        .limit(1);

      if (!existing) {
        throw new NotFoundError('Skill not found in catalogue.');
      }

      if (input.name && input.name.toLowerCase() !== existing.name.toLowerCase()) {
        const [dup] = await tx
          .select({ id: schema.skillsCatalog.id })
          .from(schema.skillsCatalog)
          .where(
            and(
              ilike(schema.skillsCatalog.name, input.name),
              ne(schema.skillsCatalog.id, skillId)
            )
          )
          .limit(1);
        if (dup) {
          throw new ConflictError(
            'A skill with this name already exists in the catalogue.'
          );
        }
      }

      const updates: Partial<typeof schema.skillsCatalog.$inferInsert> = {
        updatedAt: new Date(),
      };
      const changes: Record<string, { before: unknown; after: unknown }> = {};

      if (input.name !== undefined && input.name !== existing.name) {
        updates.name = input.name;
        changes.name = { before: existing.name, after: input.name };
      }
      if (input.category !== undefined && input.category !== existing.category) {
        updates.category = input.category;
        changes.category = { before: existing.category, after: input.category };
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

      if (Object.keys(changes).length === 0) {
        return existing;
      }

      const [updated] = await tx
        .update(schema.skillsCatalog)
        .set(updates)
        .where(eq(schema.skillsCatalog.id, skillId))
        .returning();

      await appendAuditLog(tx, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        entityType: 'skill',
        entityId: updated.id,
        entityLabel: `${updated.name} (${updated.category})`,
        action: 'update',
        changes,
      });

      return updated;
    });
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      throw new ConflictError(
        'A skill with this name already exists in the catalogue.'
      );
    }
    throw err;
  }
}

// ============================================================================
// Employee Skills
// ============================================================================

export async function listEmployeeSkills(
  database: NodePgDatabase<typeof schema>,
  employeeId: number,
  actor: PublicUser
) {
  const [employee] = await database
    .select({
      id: schema.employees.id,
      departmentId: schema.employees.departmentId,
    })
    .from(schema.employees)
    .where(eq(schema.employees.id, employeeId))
    .limit(1);

  if (!employee) {
    throw new NotFoundError('Employee record not found.');
  }

  assertEmployeeSkillReadPermission(actor, employee);

  return database
    .select({
      id: schema.employeeSkills.id,
      employeeId: schema.employeeSkills.employeeId,
      skillId: schema.employeeSkills.skillId,
      skillName: schema.skillsCatalog.name,
      category: schema.skillsCatalog.category,
      proficiencyLevel: schema.employeeSkills.proficiencyLevel,
      yearsExperience: schema.employeeSkills.yearsExperience,
      createdAt: schema.employeeSkills.createdAt,
      updatedAt: schema.employeeSkills.updatedAt,
    })
    .from(schema.employeeSkills)
    .innerJoin(
      schema.skillsCatalog,
      eq(schema.employeeSkills.skillId, schema.skillsCatalog.id)
    )
    .where(eq(schema.employeeSkills.employeeId, employeeId))
    .orderBy(
      desc(schema.employeeSkills.proficiencyLevel),
      asc(schema.skillsCatalog.name)
    );
}

export async function assignEmployeeSkill(
  database: NodePgDatabase<typeof schema>,
  employeeId: number,
  rawInput: unknown,
  actor: PublicUser
) {
  const input = assignEmployeeSkillSchema.parse(rawInput);

  try {
    return await database.transaction(async (tx) => {
      const [employee] = await tx
        .select({
          id: schema.employees.id,
          employeeCode: schema.employees.employeeCode,
          fullName: schema.employees.fullName,
          departmentId: schema.employees.departmentId,
          employmentStatus: schema.employees.employmentStatus,
        })
        .from(schema.employees)
        .where(eq(schema.employees.id, employeeId))
        .limit(1);

      if (!employee) {
        throw new NotFoundError('Employee record not found.');
      }

      assertEmployeeSkillWritePermission(actor, employee);

      if (employee.employmentStatus === 'archived') {
        throw new ConflictError(
          'Cannot modify skill assignments for an archived employee.'
        );
      }

      const [skill] = await tx
        .select()
        .from(schema.skillsCatalog)
        .where(eq(schema.skillsCatalog.id, input.skillId))
        .limit(1);

      if (!skill) {
        throw new NotFoundError('Skill not found in catalogue.');
      }

      const [existing] = await tx
        .select({ id: schema.employeeSkills.id })
        .from(schema.employeeSkills)
        .where(
          and(
            eq(schema.employeeSkills.employeeId, employeeId),
            eq(schema.employeeSkills.skillId, input.skillId)
          )
        )
        .limit(1);

      if (existing) {
        throw new ConflictError(
          'This skill is already assigned to the employee.'
        );
      }

      const formattedYears = input.yearsExperience.toFixed(1);
      const [created] = await tx
        .insert(schema.employeeSkills)
        .values({
          employeeId,
          skillId: input.skillId,
          proficiencyLevel: input.proficiencyLevel,
          yearsExperience: formattedYears,
        })
        .returning();

      await appendAuditLog(tx, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        entityType: 'employee_skill',
        entityId: created.id,
        entityLabel: `${employee.employeeCode} · ${skill.name}`,
        action: 'create',
        changes: {
          employeeId,
          skillId: skill.id,
          skillName: skill.name,
          proficiencyLevel: created.proficiencyLevel,
          yearsExperience: created.yearsExperience,
        },
      });

      return {
        ...created,
        skillName: skill.name,
        category: skill.category,
      };
    });
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      throw new ConflictError('This skill is already assigned to the employee.');
    }
    throw err;
  }
}

export async function updateEmployeeSkill(
  database: NodePgDatabase<typeof schema>,
  employeeId: number,
  skillId: number,
  rawInput: unknown,
  actor: PublicUser
) {
  const input = updateEmployeeSkillSchema.parse(rawInput);

  return database.transaction(async (tx) => {
    const [employee] = await tx
      .select({
        id: schema.employees.id,
        employeeCode: schema.employees.employeeCode,
        departmentId: schema.employees.departmentId,
        employmentStatus: schema.employees.employmentStatus,
      })
      .from(schema.employees)
      .where(eq(schema.employees.id, employeeId))
      .limit(1);

    if (!employee) {
      throw new NotFoundError('Employee record not found.');
    }

    assertEmployeeSkillWritePermission(actor, employee);

    if (employee.employmentStatus === 'archived') {
      throw new ConflictError(
        'Cannot modify skill assignments for an archived employee.'
      );
    }

    const [existing] = await tx
      .select()
      .from(schema.employeeSkills)
      .where(
        and(
          eq(schema.employeeSkills.employeeId, employeeId),
          eq(schema.employeeSkills.skillId, skillId)
        )
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundError('Employee skill assignment not found.');
    }

    const [skill] = await tx
      .select({ name: schema.skillsCatalog.name, category: schema.skillsCatalog.category })
      .from(schema.skillsCatalog)
      .where(eq(schema.skillsCatalog.id, skillId))
      .limit(1);

    const updates: Partial<typeof schema.employeeSkills.$inferInsert> = {
      updatedAt: new Date(),
    };
    const changes: Record<string, { before: unknown; after: unknown }> = {};

    if (
      input.proficiencyLevel !== undefined &&
      input.proficiencyLevel !== existing.proficiencyLevel
    ) {
      updates.proficiencyLevel = input.proficiencyLevel;
      changes.proficiencyLevel = {
        before: existing.proficiencyLevel,
        after: input.proficiencyLevel,
      };
    }

    if (input.yearsExperience !== undefined) {
      const nextYears = input.yearsExperience.toFixed(1);
      if (nextYears !== existing.yearsExperience) {
        updates.yearsExperience = nextYears;
        changes.yearsExperience = {
          before: existing.yearsExperience,
          after: nextYears,
        };
      }
    }

    if (Object.keys(changes).length === 0) {
      return {
        ...existing,
        skillName: skill?.name ?? '',
        category: skill?.category ?? 'Engineering',
      };
    }

    const [updated] = await tx
      .update(schema.employeeSkills)
      .set(updates)
      .where(eq(schema.employeeSkills.id, existing.id))
      .returning();

    await appendAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      entityType: 'employee_skill',
      entityId: updated.id,
      entityLabel: `${employee.employeeCode} · ${skill?.name ?? skillId}`,
      action: 'update',
      changes,
    });

    return {
      ...updated,
      skillName: skill?.name ?? '',
      category: skill?.category ?? 'Engineering',
    };
  });
}

export async function removeEmployeeSkill(
  database: NodePgDatabase<typeof schema>,
  employeeId: number,
  skillId: number,
  actor: PublicUser
) {
  return database.transaction(async (tx) => {
    const [employee] = await tx
      .select({
        id: schema.employees.id,
        employeeCode: schema.employees.employeeCode,
        departmentId: schema.employees.departmentId,
        employmentStatus: schema.employees.employmentStatus,
      })
      .from(schema.employees)
      .where(eq(schema.employees.id, employeeId))
      .limit(1);

    if (!employee) {
      throw new NotFoundError('Employee record not found.');
    }

    assertEmployeeSkillWritePermission(actor, employee);

    if (employee.employmentStatus === 'archived') {
      throw new ConflictError(
        'Cannot remove skill assignments for an archived employee.'
      );
    }

    const [existing] = await tx
      .select()
      .from(schema.employeeSkills)
      .where(
        and(
          eq(schema.employeeSkills.employeeId, employeeId),
          eq(schema.employeeSkills.skillId, skillId)
        )
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundError('Employee skill assignment not found.');
    }

    const [skill] = await tx
      .select({ name: schema.skillsCatalog.name })
      .from(schema.skillsCatalog)
      .where(eq(schema.skillsCatalog.id, skillId))
      .limit(1);

    await appendAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      entityType: 'employee_skill',
      entityId: existing.id,
      entityLabel: `${employee.employeeCode} · ${skill?.name ?? skillId}`,
      action: 'delete',
      changes: {
        employeeId,
        skillId,
        previousProficiencyLevel: existing.proficiencyLevel,
      },
    });

    await tx
      .delete(schema.employeeSkills)
      .where(eq(schema.employeeSkills.id, existing.id));

    return { deleted: true, employeeId, skillId };
  });
}

// ============================================================================
// Department Skill Targets
// ============================================================================

export async function listDepartmentSkillTargets(
  database: NodePgDatabase<typeof schema>,
  departmentId: number,
  actor: PublicUser
) {
  const [department] = await database
    .select()
    .from(schema.departments)
    .where(eq(schema.departments.id, departmentId))
    .limit(1);

  if (!department) {
    throw new NotFoundError('Department not found.');
  }

  if (actor.role !== 'admin') {
    if (actor.departmentId === null || actor.departmentId !== departmentId) {
      throw new ForbiddenError(
        'You may only view skill targets for your assigned department.'
      );
    }
  }

  const targets = await database
    .select({
      id: schema.departmentSkillTargets.id,
      departmentId: schema.departmentSkillTargets.departmentId,
      skillId: schema.departmentSkillTargets.skillId,
      skillName: schema.skillsCatalog.name,
      category: schema.skillsCatalog.category,
      targetProficiency: schema.departmentSkillTargets.targetProficiency,
      targetCoveragePct: schema.departmentSkillTargets.targetCoveragePct,
      createdAt: schema.departmentSkillTargets.createdAt,
      updatedAt: schema.departmentSkillTargets.updatedAt,
    })
    .from(schema.departmentSkillTargets)
    .innerJoin(
      schema.skillsCatalog,
      eq(schema.departmentSkillTargets.skillId, schema.skillsCatalog.id)
    )
    .where(eq(schema.departmentSkillTargets.departmentId, departmentId))
    .orderBy(asc(schema.skillsCatalog.name));

  return {
    department,
    items: targets,
  };
}

export async function createDepartmentSkillTarget(
  database: NodePgDatabase<typeof schema>,
  departmentId: number,
  rawInput: unknown,
  actor: PublicUser
) {
  const input = createDepartmentSkillTargetSchema.parse(rawInput);

  try {
    return await database.transaction(async (tx) => {
      const [department] = await tx
        .select()
        .from(schema.departments)
        .where(eq(schema.departments.id, departmentId))
        .limit(1);

      if (!department) {
        throw new NotFoundError('Department not found.');
      }

      const [skill] = await tx
        .select()
        .from(schema.skillsCatalog)
        .where(eq(schema.skillsCatalog.id, input.skillId))
        .limit(1);

      if (!skill) {
        throw new NotFoundError('Skill not found in catalogue.');
      }

      const [existing] = await tx
        .select({ id: schema.departmentSkillTargets.id })
        .from(schema.departmentSkillTargets)
        .where(
          and(
            eq(schema.departmentSkillTargets.departmentId, departmentId),
            eq(schema.departmentSkillTargets.skillId, input.skillId)
          )
        )
        .limit(1);

      if (existing) {
        throw new ConflictError(
          'A skill target for this department and skill already exists.'
        );
      }

      const [created] = await tx
        .insert(schema.departmentSkillTargets)
        .values({
          departmentId,
          skillId: input.skillId,
          targetProficiency: input.targetProficiency,
          targetCoveragePct: input.targetCoveragePct,
        })
        .returning();

      await appendAuditLog(tx, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        entityType: 'department_skill_target',
        entityId: created.id,
        entityLabel: `${department.code} · ${skill.name}`,
        action: 'create',
        changes: {
          departmentId,
          skillId: skill.id,
          targetProficiency: created.targetProficiency,
          targetCoveragePct: created.targetCoveragePct,
        },
      });

      return {
        ...created,
        skillName: skill.name,
        category: skill.category,
      };
    });
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      throw new ConflictError(
        'A skill target for this department and skill already exists.'
      );
    }
    throw err;
  }
}

export async function updateDepartmentSkillTarget(
  database: NodePgDatabase<typeof schema>,
  departmentId: number,
  skillId: number,
  rawInput: unknown,
  actor: PublicUser
) {
  const input = updateDepartmentSkillTargetSchema.parse(rawInput);

  return database.transaction(async (tx) => {
    const [department] = await tx
      .select()
      .from(schema.departments)
      .where(eq(schema.departments.id, departmentId))
      .limit(1);

    if (!department) {
      throw new NotFoundError('Department not found.');
    }

    const [existing] = await tx
      .select()
      .from(schema.departmentSkillTargets)
      .where(
        and(
          eq(schema.departmentSkillTargets.departmentId, departmentId),
          eq(schema.departmentSkillTargets.skillId, skillId)
        )
      )
      .limit(1);

    if (!existing) {
      throw new NotFoundError('Department skill target not found.');
    }

    const [skill] = await tx
      .select({ name: schema.skillsCatalog.name, category: schema.skillsCatalog.category })
      .from(schema.skillsCatalog)
      .where(eq(schema.skillsCatalog.id, skillId))
      .limit(1);

    const updates: Partial<typeof schema.departmentSkillTargets.$inferInsert> = {
      updatedAt: new Date(),
    };
    const changes: Record<string, { before: unknown; after: unknown }> = {};

    if (
      input.targetProficiency !== undefined &&
      input.targetProficiency !== existing.targetProficiency
    ) {
      updates.targetProficiency = input.targetProficiency;
      changes.targetProficiency = {
        before: existing.targetProficiency,
        after: input.targetProficiency,
      };
    }

    if (
      input.targetCoveragePct !== undefined &&
      input.targetCoveragePct !== existing.targetCoveragePct
    ) {
      updates.targetCoveragePct = input.targetCoveragePct;
      changes.targetCoveragePct = {
        before: existing.targetCoveragePct,
        after: input.targetCoveragePct,
      };
    }

    if (Object.keys(changes).length === 0) {
      return {
        ...existing,
        skillName: skill?.name ?? '',
        category: skill?.category ?? 'Engineering',
      };
    }

    const [updated] = await tx
      .update(schema.departmentSkillTargets)
      .set(updates)
      .where(eq(schema.departmentSkillTargets.id, existing.id))
      .returning();

    await appendAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      entityType: 'department_skill_target',
      entityId: updated.id,
      entityLabel: `${department.code} · ${skill?.name ?? skillId}`,
      action: 'update',
      changes,
    });

    return {
      ...updated,
      skillName: skill?.name ?? '',
      category: skill?.category ?? 'Engineering',
    };
  });
}
