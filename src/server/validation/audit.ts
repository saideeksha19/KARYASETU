import { z } from 'zod';
import * as schema from '../../db/schema.ts';

const dateStringSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format.')
  .refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Date must be a valid calendar date.',
  });

export const auditLogIdParamSchema = z.object({
  id: z.coerce
    .number()
    .int()
    .positive('Audit log identifier must be a positive integer.'),
});

export const listAuditLogsQuerySchema = z
  .object({
    search: z.string().trim().max(120).optional(),
    actorUserId: z.coerce.number().int().positive().optional(),
    actorEmail: z.string().trim().max(160).optional(),
    action: z.enum(schema.auditActionEnum.enumValues).optional(),
    entityType: z.enum(schema.auditEntityTypeEnum.enumValues).optional(),
    entityId: z.coerce.number().int().positive().optional(),
    fromDate: dateStringSchema.optional(),
    toDate: dateStringSchema.optional(),
    sortBy: z
      .enum(['createdAt', 'action', 'entityType', 'actorEmail'])
      .optional()
      .default('createdAt'),
    sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
    page: z.coerce.number().int().min(1).optional().default(1),
    pageSize: z.coerce.number().int().min(1).max(100).optional().default(20),
  })
  .refine(
    (data) =>
      !data.fromDate || !data.toDate || data.fromDate <= data.toDate,
    {
      message: 'fromDate must be earlier than or equal to toDate.',
      path: ['fromDate'],
    }
  );
