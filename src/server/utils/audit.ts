import type { NodePgDatabase } from 'drizzle-orm/node-postgres';
import type { DbTransaction } from '../../db/index.ts';
import * as schema from '../../db/schema.ts';

type AuditExecutor = NodePgDatabase<typeof schema> | DbTransaction;

export type AuditEntityType =
  (typeof schema.auditEntityTypeEnum.enumValues)[number];
export type AuditAction = (typeof schema.auditActionEnum.enumValues)[number];

export interface AppendAuditLogInput {
  actorUserId: number | null;
  actorEmail: string;
  actorRole: string;
  entityType: AuditEntityType;
  entityId: number | null;
  entityLabel: string;
  action: AuditAction;
  changes?: Record<string, unknown>;
}

const SENSITIVE_KEY_PATTERN =
  /password|passcode|token|secret|cookie|authorization|session|private_?note|energy_?level/i;

export function sanitizeAuditChanges(value: unknown): unknown {
  if (value === null || value === undefined) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeAuditChanges(item));
  }
  if (typeof value === 'object') {
    const sanitized: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        sanitized[key] = '[REDACTED]';
      } else {
        sanitized[key] = sanitizeAuditChanges(val);
      }
    }
    return sanitized;
  }
  return value;
}

/**
 * Strictly append-only audit logger.
 * No update or delete helpers exist for audit_logs by design.
 */
export async function appendAuditLog(
  executor: AuditExecutor,
  input: AppendAuditLogInput
) {
  const sanitized = sanitizeAuditChanges(input.changes ?? {}) as Record<
    string,
    unknown
  >;

  const [created] = await executor
    .insert(schema.auditLogs)
    .values({
      actorUserId: input.actorUserId,
      actorEmail: input.actorEmail,
      actorRole: input.actorRole,
      entityType: input.entityType,
      entityId: input.entityId,
      entityLabel: input.entityLabel,
      action: input.action,
      changesJson: sanitized,
    })
    .returning();

  return created;
}
