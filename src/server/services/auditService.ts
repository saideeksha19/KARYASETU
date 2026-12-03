import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  lte,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import * as schema from '../../db/schema.ts';
import type { PublicUser } from './authService.ts';
import { sanitizeAuditChanges } from '../utils/audit.ts';
import { ForbiddenError, NotFoundError } from '../utils/errors.ts';
import { listAuditLogsQuerySchema } from '../validation/audit.ts';

function escapeLikePattern(term: string): string {
  return term.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function redactWorkloadSensitiveFields(value: unknown): unknown {
  if (value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactWorkloadSensitiveFields(item));
  }
  if (typeof value === 'object') {
    const cleaned: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (/^(note|notes|energy_?level)$/i.test(key)) {
        cleaned[key] = '[REDACTED]';
      } else {
        cleaned[key] = redactWorkloadSensitiveFields(val);
      }
    }
    return cleaned;
  }
  return value;
}

/**
 * Applies defense-in-depth redaction on read so historical or legacy rows
 * can never expose sensitive credentials, private check-in notes, energy levels,
 * or internal manager follow-up notes.
 */
function sanitizeAuditChangesForRead(
  entityType: (typeof schema.auditEntityTypeEnum.enumValues)[number],
  rawChanges: Record<string, unknown>
): Record<string, unknown> {
  const baseSanitized = sanitizeAuditChanges(rawChanges) as Record<
    string,
    unknown
  >;

  if (
    entityType === 'workload_checkin' ||
    entityType === 'workload_followup'
  ) {
    return redactWorkloadSensitiveFields(baseSanitized) as Record<
      string,
      unknown
    >;
  }

  return baseSanitized;
}

export async function listAuditLogs(
  database: NodePgDatabase<typeof schema>,
  rawQuery: unknown,
  actor: PublicUser
) {
  if (actor.role !== 'admin') {
    throw new ForbiddenError(
      'Audit history is strictly restricted to administrators.'
    );
  }

  const query = listAuditLogsQuerySchema.parse(rawQuery);
  const conditions: SQL[] = [];

  if (query.actorUserId !== undefined) {
    conditions.push(eq(schema.auditLogs.actorUserId, query.actorUserId));
  }
  if (query.actorEmail && query.actorEmail.length > 0) {
    conditions.push(
      ilike(schema.auditLogs.actorEmail, `%${escapeLikePattern(query.actorEmail)}%`)
    );
  }
  if (query.action) {
    conditions.push(eq(schema.auditLogs.action, query.action));
  }
  if (query.entityType) {
    conditions.push(eq(schema.auditLogs.entityType, query.entityType));
  }
  if (query.entityId !== undefined) {
    conditions.push(eq(schema.auditLogs.entityId, query.entityId));
  }
  if (query.fromDate) {
    conditions.push(
      gte(schema.auditLogs.createdAt, new Date(`${query.fromDate}T00:00:00.000Z`))
    );
  }
  if (query.toDate) {
    conditions.push(
      lte(schema.auditLogs.createdAt, new Date(`${query.toDate}T23:59:59.999Z`))
    );
  }
  if (query.search && query.search.length > 0) {
    const pattern = `%${escapeLikePattern(query.search)}%`;
    conditions.push(
      or(
        ilike(schema.auditLogs.actorEmail, pattern),
        ilike(schema.auditLogs.entityLabel, pattern),
        ilike(schema.auditLogs.actorRole, pattern)
      )!
    );
  }

  const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
  const dir = query.sortOrder === 'desc' ? desc : asc;
  const orderByCol = (() => {
    switch (query.sortBy) {
      case 'action':
        return dir(schema.auditLogs.action);
      case 'entityType':
        return dir(schema.auditLogs.entityType);
      case 'actorEmail':
        return dir(schema.auditLogs.actorEmail);
      case 'createdAt':
      default:
        return dir(schema.auditLogs.createdAt);
    }
  })();

  const [{ totalItems }] = await database
    .select({ totalItems: sql<number>`count(*)::int` })
    .from(schema.auditLogs)
    .where(whereClause);

  const offset = (query.page - 1) * query.pageSize;
  const rows = await database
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
      changesJson: schema.auditLogs.changesJson,
      createdAt: schema.auditLogs.createdAt,
    })
    .from(schema.auditLogs)
    .leftJoin(schema.users, eq(schema.auditLogs.actorUserId, schema.users.id))
    .where(whereClause)
    .orderBy(orderByCol, desc(schema.auditLogs.id))
    .limit(query.pageSize)
    .offset(offset);

  const items = rows.map((row) => ({
    id: row.id,
    actorUserId: row.actorUserId,
    actorEmail: row.actorEmail,
    actorRole: row.actorRole,
    actorName: row.actorName ?? null,
    entityType: row.entityType,
    entityId: row.entityId,
    entityLabel: row.entityLabel,
    action: row.action,
    changes: sanitizeAuditChangesForRead(row.entityType, row.changesJson),
    createdAt: row.createdAt,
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

export async function getAuditLogById(
  database: NodePgDatabase<typeof schema>,
  auditLogId: number,
  actor: PublicUser
) {
  if (actor.role !== 'admin') {
    throw new ForbiddenError(
      'Audit history is strictly restricted to administrators.'
    );
  }

  const [row] = await database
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
      changesJson: schema.auditLogs.changesJson,
      createdAt: schema.auditLogs.createdAt,
    })
    .from(schema.auditLogs)
    .leftJoin(schema.users, eq(schema.auditLogs.actorUserId, schema.users.id))
    .where(eq(schema.auditLogs.id, auditLogId))
    .limit(1);

  if (!row) {
    throw new NotFoundError('Audit log entry not found.');
  }

  // Returns the immutable stored snapshot regardless of whether the target entity still exists
  return {
    id: row.id,
    actorUserId: row.actorUserId,
    actorEmail: row.actorEmail,
    actorRole: row.actorRole,
    actorName: row.actorName ?? null,
    entityType: row.entityType,
    entityId: row.entityId,
    entityLabel: row.entityLabel,
    action: row.action,
    changes: sanitizeAuditChangesForRead(row.entityType, row.changesJson),
    createdAt: row.createdAt,
  };
}
