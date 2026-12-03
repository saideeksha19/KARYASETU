import { z } from 'zod';

export const recognitionCategoryValues = [
  'delivery_impact',
  'technical_craft',
  'collaboration',
  'mentorship',
  'innovation',
] as const;

export const moderationStatusValues = [
  'approved',
  'flagged',
  'hidden',
] as const;

const dateStringSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format.')
  .refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Date must be a valid calendar date.',
  });

export const recognitionIdParamSchema = z.object({
  id: z.coerce
    .number()
    .int()
    .positive('Recognition identifier must be a positive integer.'),
});

export const listRecognitionsQuerySchema = z
  .object({
    search: z.string().trim().max(120).optional(),
    employeeId: z.coerce.number().int().positive().optional(),
    departmentId: z.coerce.number().int().positive().optional(),
    category: z.enum(recognitionCategoryValues).optional(),
    moderationStatus: z.enum(moderationStatusValues).optional(),
    includeArchived: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => v === 'true'),
    fromDate: dateStringSchema.optional(),
    toDate: dateStringSchema.optional(),
    sortBy: z
      .enum(['createdAt', 'updatedAt', 'title', 'category', 'moderationStatus'])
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

export const createRecognitionSchema = z
  .object({
    recipientEmployeeId: z.coerce
      .number()
      .int()
      .positive('A valid recipientEmployeeId is required.'),
    category: z.enum(recognitionCategoryValues),
    title: z
      .string()
      .trim()
      .min(3, 'Recognition title must be at least 3 characters.')
      .max(160, 'Recognition title must not exceed 160 characters.'),
    message: z
      .string()
      .trim()
      .min(5, 'Recognition message must be at least 5 characters.')
      .max(1500, 'Recognition message must not exceed 1500 characters.'),
    relatedGoalId: z.coerce.number().int().positive().nullable().optional(),
    relatedTaskId: z.coerce.number().int().positive().nullable().optional(),
  })
  .strict();

export const updateRecognitionSchema = z
  .object({
    category: z.enum(recognitionCategoryValues).optional(),
    title: z
      .string()
      .trim()
      .min(3, 'Recognition title must be at least 3 characters.')
      .max(160, 'Recognition title must not exceed 160 characters.')
      .optional(),
    message: z
      .string()
      .trim()
      .min(5, 'Recognition message must be at least 5 characters.')
      .max(1500, 'Recognition message must not exceed 1500 characters.')
      .optional(),
    relatedGoalId: z.coerce.number().int().positive().nullable().optional(),
    relatedTaskId: z.coerce.number().int().positive().nullable().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update a recognition.',
  });

export const moderateRecognitionSchema = z
  .object({
    moderationStatus: z.enum(moderationStatusValues),
    moderationReason: z
      .string()
      .trim()
      .max(500, 'Moderation reason must not exceed 500 characters.')
      .nullable()
      .optional(),
  })
  .strict()
  .refine(
    (data) => {
      if (
        data.moderationStatus === 'flagged' ||
        data.moderationStatus === 'hidden'
      ) {
        return (
          typeof data.moderationReason === 'string' &&
          data.moderationReason.trim().length >= 3
        );
      }
      return true;
    },
    {
      message:
        'A moderationReason of at least 3 characters is required when flagging or hiding a recognition.',
      path: ['moderationReason'],
    }
  );
