import {
  and,
  asc,
  desc,
  eq,
  exists,
  ilike,
  inArray,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../../db/schema.ts';
import type { PublicUser } from './authService.ts';
import { appendAuditLog } from '../utils/audit.ts';
import {
  ForbiddenError,
  NotFoundError,
} from '../utils/errors.ts';
import {
  createOpportunitySchema,
  listOpportunitiesQuerySchema,
  updateOpportunitySchema,
} from '../validation/opportunities.ts';

function escapeLikePattern(term: string): string {
  return term.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function assertManagerOrAdminDeptScope(
  actor: PublicUser,
  departmentId: number
): void {
  if (actor.role === 'admin') return;
  if (actor.role === 'manager') {
    if (actor.departmentId === null || actor.departmentId !== departmentId) {
      throw new ForbiddenError(
        'Managers may only manage internal opportunities within their assigned department.'
      );
    }
    return;
  }
  throw new ForbiddenError(
    'Employees do not have permission to create or modify internal opportunities.'
  );
}

export async function listOpportunities(
  database: NodePgDatabase<typeof schema>,
  rawQuery: unknown,
  actor: PublicUser
) {
  const query = listOpportunitiesQuerySchema.parse(rawQuery);
  const conditions: SQL[] = [];

  if (actor.role === 'employee') {
    if (query.status && query.status !== 'open') {
      throw new ForbiddenError(
        'Employees may only browse open internal opportunities.'
      );
    }
    conditions.push(eq(schema.internalOpportunities.status, 'open'));
  } else if (actor.role === 'manager') {
    if (actor.departmentId === null) {
      throw new ForbiddenError(
        'Manager account has no assigned department scope.'
      );
    }
    if (
      query.status &&
      query.status !== 'open' &&
      query.departmentId !== undefined &&
      query.departmentId !== actor.departmentId
    ) {
      throw new ForbiddenError(
        'Managers may only view non-open opportunities within their assigned department.'
      );
    }
    if (query.status && query.status !== 'open') {
      conditions.push(
        eq(schema.internalOpportunities.departmentId, actor.departmentId)
      );
    } else if (!query.status && !query.availableOnly) {
      // Managers can browse open opportunities org-wide and all statuses in their own department
      conditions.push(
        or(
          eq(schema.internalOpportunities.status, 'open'),
          eq(schema.internalOpportunities.departmentId, actor.departmentId)
        )!
      );
    }
  }

  if (query.departmentId !== undefined) {
    conditions.push(
      eq(schema.internalOpportunities.departmentId, query.departmentId)
    );
  }
  if (query.opportunityType) {
    conditions.push(
      eq(schema.internalOpportunities.opportunityType, query.opportunityType)
    );
  }
  if (query.availableOnly) {
    conditions.push(eq(schema.internalOpportunities.status, 'open'));
  } else if (query.status) {
    conditions.push(eq(schema.internalOpportunities.status, query.status));
  }

  if (query.search && query.search.length > 0) {
    const pattern = `%${escapeLikePattern(query.search)}%`;
    conditions.push(
      or(
        ilike(schema.internalOpportunities.title, pattern),
        ilike(schema.internalOpportunities.description, pattern),
        ilike(schema.departments.name, pattern),
        ilike(schema.departments.code, pattern)
      )!
    );
  }

  if (query.skillId !== undefined) {
    conditions.push(
      exists(
        database
          .select({ id: schema.opportunitySkills.id })
          .from(schema.opportunitySkills)
          .where(
            and(
              eq(
                schema.opportunitySkills.opportunityId,
                schema.internalOpportunities.id
              ),
              eq(schema.opportunitySkills.skillId, query.skillId)
            )
          )
      )
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const dir = query.sortOrder === 'desc' ? desc : asc;
  const orderByCol = (() => {
    switch (query.sortBy) {
      case 'title':
        return dir(schema.internalOpportunities.title);
      case 'startDate':
        return dir(schema.internalOpportunities.startDate);
      case 'weeklyHoursRequired':
        return dir(schema.internalOpportunities.weeklyHoursRequired);
      case 'status':
        return dir(schema.internalOpportunities.status);
      case 'opportunityType':
        return dir(schema.internalOpportunities.opportunityType);
      case 'createdAt':
      default:
        return dir(schema.internalOpportunities.createdAt);
    }
  })();

  const [{ totalItems }] = await database
    .select({ totalItems: sql<number>`count(*)::int` })
    .from(schema.internalOpportunities)
    .innerJoin(
      schema.departments,
      eq(schema.internalOpportunities.departmentId, schema.departments.id)
    )
    .where(whereClause);

  const offset = (query.page - 1) * query.pageSize;
  const rows = await database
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
      createdByUserId: schema.internalOpportunities.createdByUserId,
      createdAt: schema.internalOpportunities.createdAt,
      updatedAt: schema.internalOpportunities.updatedAt,
    })
    .from(schema.internalOpportunities)
    .innerJoin(
      schema.departments,
      eq(schema.internalOpportunities.departmentId, schema.departments.id)
    )
    .where(whereClause)
    .orderBy(orderByCol, asc(schema.internalOpportunities.id))
    .limit(query.pageSize)
    .offset(offset);

  const skillsByOppId = new Map<
    number,
    Array<{
      id: number;
      skillId: number;
      skillName: string;
      category: string;
      minProficiency: number;
      requirementType: 'required' | 'preferred';
    }>
  >();

  if (rows.length > 0) {
    const oppIds = rows.map((r) => r.id);
    const skillRows = await database
      .select({
        id: schema.opportunitySkills.id,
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
      );

    for (const sr of skillRows) {
      const list = skillsByOppId.get(sr.opportunityId) ?? [];
      list.push({
        id: sr.id,
        skillId: sr.skillId,
        skillName: sr.skillName,
        category: sr.category,
        minProficiency: sr.minProficiency,
        requirementType: sr.requirementType,
      });
      skillsByOppId.set(sr.opportunityId, list);
    }
  }

  const items = rows.map((r) => ({
    ...r,
    skills: skillsByOppId.get(r.id) ?? [],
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

export async function getOpportunityById(
  database: NodePgDatabase<typeof schema>,
  opportunityId: number,
  actor: PublicUser
) {
  const [opp] = await database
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
      createdByUserId: schema.internalOpportunities.createdByUserId,
      createdAt: schema.internalOpportunities.createdAt,
      updatedAt: schema.internalOpportunities.updatedAt,
    })
    .from(schema.internalOpportunities)
    .innerJoin(
      schema.departments,
      eq(schema.internalOpportunities.departmentId, schema.departments.id)
    )
    .where(eq(schema.internalOpportunities.id, opportunityId))
    .limit(1);

  if (!opp) {
    throw new NotFoundError('Internal opportunity not found.');
  }

  if (actor.role === 'employee' && opp.status !== 'open') {
    throw new ForbiddenError(
      'Employees may only view open internal opportunities.'
    );
  }
  if (
    actor.role === 'manager' &&
    opp.status !== 'open' &&
    (actor.departmentId === null || opp.departmentId !== actor.departmentId)
  ) {
    throw new ForbiddenError(
      'Managers may only view non-open opportunities within their assigned department.'
    );
  }

  const skills = await database
    .select({
      id: schema.opportunitySkills.id,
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
    .where(eq(schema.opportunitySkills.opportunityId, opportunityId))
    .orderBy(
      asc(schema.opportunitySkills.requirementType),
      desc(schema.opportunitySkills.minProficiency),
      asc(schema.skillsCatalog.name)
    );

  return {
    ...opp,
    skills,
  };
}

export async function createOpportunity(
  database: NodePgDatabase<typeof schema>,
  rawInput: unknown,
  actor: PublicUser
) {
  if (actor.role === 'employee') {
    throw new ForbiddenError(
      'Employees cannot create internal opportunities.'
    );
  }

  const input = createOpportunitySchema.parse(rawInput);

  return database.transaction(async (tx) => {
    const [department] = await tx
      .select({
        id: schema.departments.id,
        code: schema.departments.code,
        name: schema.departments.name,
      })
      .from(schema.departments)
      .where(eq(schema.departments.id, input.departmentId))
      .limit(1);

    if (!department) {
      throw new NotFoundError('Department not found.');
    }

    assertManagerOrAdminDeptScope(actor, department.id);

    const skillIds = input.skills.map((s) => s.skillId);
    const catalogMap = new Map<
      number,
      { id: number; name: string; category: string }
    >();

    if (skillIds.length > 0) {
      const catalogRows = await tx
        .select({
          id: schema.skillsCatalog.id,
          name: schema.skillsCatalog.name,
          category: schema.skillsCatalog.category,
        })
        .from(schema.skillsCatalog)
        .where(inArray(schema.skillsCatalog.id, skillIds));

      for (const row of catalogRows) {
        catalogMap.set(row.id, row);
      }

      if (catalogMap.size !== skillIds.length) {
        throw new NotFoundError(
          'One or more specified skills were not found in the skills catalogue.'
        );
      }
    }

    const [created] = await tx
      .insert(schema.internalOpportunities)
      .values({
        title: input.title,
        opportunityType: input.opportunityType,
        departmentId: department.id,
        description: input.description,
        weeklyHoursRequired: input.weeklyHoursRequired,
        startDate: input.startDate ?? null,
        status: input.status,
        createdByUserId: actor.id,
      })
      .returning();

    const createdSkills: Array<{
      id: number;
      skillId: number;
      skillName: string;
      category: string;
      minProficiency: number;
      requirementType: 'required' | 'preferred';
    }> = [];

    for (const s of input.skills) {
      const [insertedSkill] = await tx
        .insert(schema.opportunitySkills)
        .values({
          opportunityId: created.id,
          skillId: s.skillId,
          minProficiency: s.minProficiency,
          requirementType: s.requirementType,
        })
        .returning();

      const meta = catalogMap.get(s.skillId)!;
      createdSkills.push({
        id: insertedSkill.id,
        skillId: insertedSkill.skillId,
        skillName: meta.name,
        category: meta.category,
        minProficiency: insertedSkill.minProficiency,
        requirementType: insertedSkill.requirementType,
      });
    }

    await appendAuditLog(tx, {
      actorUserId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      entityType: 'opportunity',
      entityId: created.id,
      entityLabel: `${department.code} · ${created.title}`,
      action: 'create',
      changes: {
        title: created.title,
        opportunityType: created.opportunityType,
        departmentId: created.departmentId,
        weeklyHoursRequired: created.weeklyHoursRequired,
        status: created.status,
        skillCount: createdSkills.length,
      },
    });

    return {
      ...created,
      departmentCode: department.code,
      departmentName: department.name,
      skills: createdSkills,
    };
  });
}

export async function updateOpportunity(
  database: NodePgDatabase<typeof schema>,
  opportunityId: number,
  rawInput: unknown,
  actor: PublicUser
) {
  if (actor.role === 'employee') {
    throw new ForbiddenError(
      'Employees cannot modify internal opportunities.'
    );
  }

  const input = updateOpportunitySchema.parse(rawInput);

  return database.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(schema.internalOpportunities)
      .where(eq(schema.internalOpportunities.id, opportunityId))
      .for('update');

    if (!existing) {
      throw new NotFoundError('Internal opportunity not found.');
    }

    assertManagerOrAdminDeptScope(actor, existing.departmentId);

    let targetDepartmentId = existing.departmentId;
    if (
      input.departmentId !== undefined &&
      input.departmentId !== existing.departmentId
    ) {
      const [nextDept] = await tx
        .select({ id: schema.departments.id })
        .from(schema.departments)
        .where(eq(schema.departments.id, input.departmentId))
        .limit(1);

      if (!nextDept) {
        throw new NotFoundError('Target department not found.');
      }

      if (
        actor.role === 'manager' &&
        nextDept.id !== actor.departmentId
      ) {
        throw new ForbiddenError(
          'Managers may not transfer internal opportunities to another department.'
        );
      }

      targetDepartmentId = nextDept.id;
    }

    const [deptMeta] = await tx
      .select({ code: schema.departments.code, name: schema.departments.name })
      .from(schema.departments)
      .where(eq(schema.departments.id, targetDepartmentId))
      .limit(1);

    const updates: Partial<typeof schema.internalOpportunities.$inferInsert> = {
      updatedAt: new Date(),
    };
    const changes: Record<string, unknown> = {};

    if (input.title !== undefined && input.title !== existing.title) {
      updates.title = input.title;
      changes.title = { before: existing.title, after: input.title };
    }
    if (
      input.opportunityType !== undefined &&
      input.opportunityType !== existing.opportunityType
    ) {
      updates.opportunityType = input.opportunityType;
      changes.opportunityType = {
        before: existing.opportunityType,
        after: input.opportunityType,
      };
    }
    if (
      input.departmentId !== undefined &&
      input.departmentId !== existing.departmentId
    ) {
      updates.departmentId = input.departmentId;
      changes.departmentId = {
        before: existing.departmentId,
        after: input.departmentId,
      };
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
      input.weeklyHoursRequired !== undefined &&
      input.weeklyHoursRequired !== existing.weeklyHoursRequired
    ) {
      updates.weeklyHoursRequired = input.weeklyHoursRequired;
      changes.weeklyHoursRequired = {
        before: existing.weeklyHoursRequired,
        after: input.weeklyHoursRequired,
      };
    }
    if (
      input.startDate !== undefined &&
      input.startDate !== existing.startDate
    ) {
      updates.startDate = input.startDate;
      changes.startDate = {
        before: existing.startDate,
        after: input.startDate,
      };
    }
    if (input.status !== undefined && input.status !== existing.status) {
      updates.status = input.status;
      changes.status = { before: existing.status, after: input.status };
    }

    if (input.skills !== undefined) {
      const skillIds = input.skills.map((s) => s.skillId);
      if (skillIds.length > 0) {
        const catalogRows = await tx
          .select({ id: schema.skillsCatalog.id })
          .from(schema.skillsCatalog)
          .where(inArray(schema.skillsCatalog.id, skillIds));
        if (catalogRows.length !== skillIds.length) {
          throw new NotFoundError(
            'One or more specified skills were not found in the skills catalogue.'
          );
        }
      }

      await tx
        .delete(schema.opportunitySkills)
        .where(eq(schema.opportunitySkills.opportunityId, opportunityId));

      for (const s of input.skills) {
        await tx.insert(schema.opportunitySkills).values({
          opportunityId,
          skillId: s.skillId,
          minProficiency: s.minProficiency,
          requirementType: s.requirementType,
        });
      }

      changes.skillsUpdated = true;
      changes.skillCount = input.skills.length;
    }

    let finalRecord = existing;
    if (Object.keys(changes).length > 0) {
      const [updated] = await tx
        .update(schema.internalOpportunities)
        .set(updates)
        .where(eq(schema.internalOpportunities.id, opportunityId))
        .returning();
      finalRecord = updated;

      await appendAuditLog(tx, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        entityType: 'opportunity',
        entityId: finalRecord.id,
        entityLabel: `${deptMeta?.code ?? ''} · ${finalRecord.title}`,
        action: 'update',
        changes,
      });
    }

    const updatedSkills = await tx
      .select({
        id: schema.opportunitySkills.id,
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
      .where(eq(schema.opportunitySkills.opportunityId, opportunityId))
      .orderBy(
        asc(schema.opportunitySkills.requirementType),
        desc(schema.opportunitySkills.minProficiency),
        asc(schema.skillsCatalog.name)
      );

    return {
      ...finalRecord,
      departmentCode: deptMeta?.code ?? '',
      departmentName: deptMeta?.name ?? '',
      skills: updatedSkills,
    };
  });
}
