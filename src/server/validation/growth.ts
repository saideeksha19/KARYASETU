import { z } from 'zod';

export const goalStatusValues = [
  'not_started',
  'in_progress',
  'completed',
  'paused',
] as const;

const optionalDateStringSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Due date must be in YYYY-MM-DD format.')
  .refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Due date must be a valid calendar date.',
  })
  .nullable()
  .optional();

export const goalParamsSchema = z.object({
  id: z.coerce.number().int().positive('Goal identifier must be a positive integer.'),
});

export const milestoneParamsSchema = z.object({
  id: z.coerce.number().int().positive('Goal identifier must be a positive integer.'),
  milestoneId: z.coerce
    .number()
    .int()
    .positive('Milestone identifier must be a positive integer.'),
});

export const listGoalsQuerySchema = z.object({
  employeeId: z.coerce.number().int().positive().optional(),
  status: z.enum(goalStatusValues).optional(),
  targetSkillId: z.coerce.number().int().positive().optional(),
  sourceOpportunityId: z.coerce.number().int().positive().optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(20),
});

export const createMilestoneInputSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, 'Milestone title must be at least 2 characters.')
      .max(160, 'Milestone title must not exceed 160 characters.'),
    notes: z
      .string()
      .trim()
      .max(500, 'Milestone notes must not exceed 500 characters.')
      .optional()
      .default(''),
    isCompleted: z.boolean().optional().default(false),
    sortOrder: z.coerce.number().int().min(0).max(1000).optional(),
  })
  .strict();

export const updateMilestoneSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, 'Milestone title must be at least 2 characters.')
      .max(160, 'Milestone title must not exceed 160 characters.')
      .optional(),
    notes: z
      .string()
      .trim()
      .max(500, 'Milestone notes must not exceed 500 characters.')
      .optional(),
    isCompleted: z.boolean().optional(),
    sortOrder: z.coerce.number().int().min(0).max(1000).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one milestone field must be provided for update.',
  });

export const createGoalSchema = z
  .object({
    employeeId: z.coerce
      .number()
      .int()
      .positive('A valid employeeId is required.'),
    targetSkillId: z.coerce.number().int().positive().nullable().optional(),
    sourceOpportunityId: z.coerce.number().int().positive().nullable().optional(),
    title: z
      .string()
      .trim()
      .min(3, 'Goal title must be at least 3 characters.')
      .max(160, 'Goal title must not exceed 160 characters.'),
    description: z
      .string()
      .trim()
      .max(1000, 'Description must not exceed 1000 characters.')
      .optional()
      .default(''),
    dueDate: optionalDateStringSchema,
    fromSkillGap: z.boolean().optional().default(false),
    milestones: z.array(createMilestoneInputSchema).max(20).optional(),
  })
  .strict();

export const updateGoalSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, 'Goal title must be at least 3 characters.')
      .max(160, 'Goal title must not exceed 160 characters.')
      .optional(),
    description: z
      .string()
      .trim()
      .max(1000, 'Description must not exceed 1000 characters.')
      .optional(),
    targetSkillId: z.coerce.number().int().positive().nullable().optional(),
    sourceOpportunityId: z.coerce.number().int().positive().nullable().optional(),
    status: z.enum(goalStatusValues).optional(),
    dueDate: optionalDateStringSchema,
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update a development goal.',
  });
