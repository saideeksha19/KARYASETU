import { asc, eq, or, sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import { db as defaultDb } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';
import type { PublicUser } from './authService.ts';
import { appendAuditLog } from '../utils/audit.ts';
import { ConflictError, NotFoundError } from '../utils/errors.ts';
import {
  createDepartmentSchema,
  updateDepartmentSchema,
} from '../validation/employees.ts';

function isPgUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: string }).code === '23505'
  );
}

export async function listDepartments(
  database: NodePgDatabase<typeof schema> = defaultDb
) {
  const rows = await database
    .select({
      id: schema.departments.id,
      name: schema.departments.name,
      code: schema.departments.code,
      description: schema.departments.description,
      createdAt: schema.departments.createdAt,
      updatedAt: schema.departments.updatedAt,
      totalEmployees: sql<number>`count(${schema.employees.id})::int`,
      activeEmployees: sql<number>`count(*) filter (where ${schema.employees.employmentStatus} = 'active')::int`,
    })
    .from(schema.departments)
    .leftJoin(
      schema.employees,
      eq(schema.employees.departmentId, schema.departments.id)
    )
    .groupBy(schema.departments.id)
    .orderBy(asc(schema.departments.name));

  return rows;
}

export async function getDepartmentById(
  database: NodePgDatabase<typeof schema>,
  departmentId: number
) {
  const [row] = await database
    .select({
      id: schema.departments.id,
      name: schema.departments.name,
      code: schema.departments.code,
      description: schema.departments.description,
      createdAt: schema.departments.createdAt,
      updatedAt: schema.departments.updatedAt,
      totalEmployees: sql<number>`count(${schema.employees.id})::int`,
      activeEmployees: sql<number>`count(*) filter (where ${schema.employees.employmentStatus} = 'active')::int`,
    })
    .from(schema.departments)
    .leftJoin(
      schema.employees,
      eq(schema.employees.departmentId, schema.departments.id)
    )
    .where(eq(schema.departments.id, departmentId))
    .groupBy(schema.departments.id)
    .limit(1);

  if (!row) {
    throw new NotFoundError('Department not found.');
  }

  return row;
}

export async function createDepartment(
  database: NodePgDatabase<typeof schema>,
  rawInput: unknown,
  actor: PublicUser
) {
  const input = createDepartmentSchema.parse(rawInput);

  try {
    return await database.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: schema.departments.id })
        .from(schema.departments)
        .where(
          or(
            eq(schema.departments.name, input.name),
            eq(schema.departments.code, input.code)
          )
        )
        .limit(1);

      if (existing) {
        throw new ConflictError(
          'A department with this name or code already exists.'
        );
      }

      const [created] = await tx
        .insert(schema.departments)
        .values({
          name: input.name,
          code: input.code,
          description: input.description,
        })
        .returning();

      await appendAuditLog(tx, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        entityType: 'department',
        entityId: created.id,
        entityLabel: `${created.code} · ${created.name}`,
        action: 'create',
        changes: {
          name: created.name,
          code: created.code,
          description: created.description,
        },
      });

      return created;
    });
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      throw new ConflictError(
        'A department with this name or code already exists.'
      );
    }
    throw err;
  }
}

export async function updateDepartment(
  database: NodePgDatabase<typeof schema>,
  departmentId: number,
  rawInput: unknown,
  actor: PublicUser
) {
  const input = updateDepartmentSchema.parse(rawInput);

  try {
    return await database.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(schema.departments)
        .where(eq(schema.departments.id, departmentId))
        .limit(1);

      if (!existing) {
        throw new NotFoundError('Department not found.');
      }

      const updates: Partial<typeof schema.departments.$inferInsert> = {
        updatedAt: new Date(),
      };
      const changes: Record<string, { before: unknown; after: unknown }> = {};

      if (input.name !== undefined && input.name !== existing.name) {
        updates.name = input.name;
        changes.name = { before: existing.name, after: input.name };
      }
      if (input.code !== undefined && input.code !== existing.code) {
        updates.code = input.code;
        changes.code = { before: existing.code, after: input.code };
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
        .update(schema.departments)
        .set(updates)
        .where(eq(schema.departments.id, departmentId))
        .returning();

      await appendAuditLog(tx, {
        actorUserId: actor.id,
        actorEmail: actor.email,
        actorRole: actor.role,
        entityType: 'department',
        entityId: updated.id,
        entityLabel: `${updated.code} · ${updated.name}`,
        action: 'update',
        changes,
      });

      return updated;
    });
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      throw new ConflictError(
        'A department with this name or code already exists.'
      );
    }
    throw err;
  }
}
