import { z } from 'zod';

export const taskPriorityValues = [
  'low',
  'medium',
  'high',
  'critical',
] as const;

export const taskStatusValues = [
  'assigned',
  'in_progress',
  'completed',
] as const;

export const checkinPrivacyValues = [
  'aggregate_only',
  'manager_visible',
] as const;

export const followupActionValues = [
  'task_rebalance',
  'scope_adjustment',
  'checkin_meeting',
  'recovery_time',
] as const;

export const followupStatusValues = [
  'planned',
  'in_progress',
  'completed',
] as const;

const dateStringSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format.')
  .refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Date must be a valid calendar date.',
  });

const optionalNullableDateStringSchema = dateStringSchema.nullable().optional();

export const taskIdParamSchema = z.object({
  id: z.coerce.number().int().positive('Task identifier must be a positive integer.'),
});

export const checkinIdParamSchema = z.object({
  id: z.coerce.number().int().positive('Check-in identifier must be a positive integer.'),
});

export const followupIdParamSchema = z.object({
  id: z.coerce.number().int().positive('Follow-up identifier must be a positive integer.'),
});

export const listTasksQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  employeeId: z.coerce.number().int().positive().optional(),
  departmentId: z.coerce.number().int().positive().optional(),
  status: z.enum(taskStatusValues).optional(),
  priority: z.enum(taskPriorityValues).optional(),
  overdueOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  sortBy: z
    .enum(['dueDate', 'priority', 'status', 'estimatedHours', 'createdAt', 'title'])
    .optional()
    .default('dueDate'),
  sortOrder: z.enum(['asc', 'desc']).optional().default('asc'),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(20),
});

export const createTaskSchema = z
  .object({
    employeeId: z.coerce
      .number()
      .int()
      .positive('A valid employeeId is required.'),
    title: z
      .string()
      .trim()
      .min(2, 'Task title must be at least 2 characters.')
      .max(160, 'Task title must not exceed 160 characters.'),
    projectArea: z
      .string()
      .trim()
      .max(120, 'Project area must not exceed 120 characters.')
      .optional()
      .default(''),
    estimatedHours: z.coerce
      .number()
      .min(0.5, 'Estimated hours must be at least 0.5 hours.')
      .max(200, 'Estimated hours cannot exceed 200 hours.'),
    priority: z.enum(taskPriorityValues).optional().default('medium'),
    status: z.enum(taskStatusValues).optional().default('assigned'),
    dueDate: optionalNullableDateStringSchema,
  })
  .strict();

export const updateTaskSchema = z
  .object({
    employeeId: z.coerce.number().int().positive().optional(),
    title: z
      .string()
      .trim()
      .min(2, 'Task title must be at least 2 characters.')
      .max(160, 'Task title must not exceed 160 characters.')
      .optional(),
    projectArea: z
      .string()
      .trim()
      .max(120, 'Project area must not exceed 120 characters.')
      .optional(),
    estimatedHours: z.coerce
      .number()
      .min(0.5, 'Estimated hours must be at least 0.5 hours.')
      .max(200, 'Estimated hours cannot exceed 200 hours.')
      .optional(),
    priority: z.enum(taskPriorityValues).optional(),
    status: z.enum(taskStatusValues).optional(),
    dueDate: optionalNullableDateStringSchema,
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update a workload task.',
  });

export const listCheckinsQuerySchema = z.object({
  employeeId: z.coerce.number().int().positive().optional(),
  departmentId: z.coerce.number().int().positive().optional(),
  weekStartDate: dateStringSchema.optional(),
  privacyLevel: z.enum(checkinPrivacyValues).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(20),
});

export const createCheckinSchema = z
  .object({
    employeeId: z.coerce.number().int().positive().optional(),
    weekStartDate: dateStringSchema,
    regularHours: z.coerce
      .number()
      .min(0, 'Regular hours cannot be negative.')
      .max(80, 'Regular hours cannot exceed 80 hours.'),
    overtimeHours: z.coerce
      .number()
      .min(0, 'Overtime hours cannot be negative.')
      .max(60, 'Overtime hours cannot exceed 60 hours.')
      .optional()
      .default(0),
    energyLevel: z.coerce
      .number()
      .int('Energy level must be an integer between 1 and 5.')
      .min(1, 'Energy level must be at least 1.')
      .max(5, 'Energy level cannot exceed 5.'),
    note: z
      .string()
      .trim()
      .max(500, 'Check-in note must not exceed 500 characters.')
      .nullable()
      .optional(),
    privacyLevel: z
      .enum(checkinPrivacyValues)
      .optional()
      .default('aggregate_only'),
  })
  .strict();

export const updateCheckinSchema = z
  .object({
    regularHours: z.coerce
      .number()
      .min(0, 'Regular hours cannot be negative.')
      .max(80, 'Regular hours cannot exceed 80 hours.')
      .optional(),
    overtimeHours: z.coerce
      .number()
      .min(0, 'Overtime hours cannot be negative.')
      .max(60, 'Overtime hours cannot exceed 60 hours.')
      .optional(),
    energyLevel: z.coerce
      .number()
      .int('Energy level must be an integer between 1 and 5.')
      .min(1, 'Energy level must be at least 1.')
      .max(5, 'Energy level cannot exceed 5.')
      .optional(),
    note: z
      .string()
      .trim()
      .max(500, 'Check-in note must not exceed 500 characters.')
      .nullable()
      .optional(),
    privacyLevel: z.enum(checkinPrivacyValues).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update a workload check-in.',
  });

export const listFollowupsQuerySchema = z.object({
  employeeId: z.coerce.number().int().positive().optional(),
  departmentId: z.coerce.number().int().positive().optional(),
  status: z.enum(followupStatusValues).optional(),
  actionType: z.enum(followupActionValues).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(20),
});

export const createFollowupSchema = z
  .object({
    employeeId: z.coerce
      .number()
      .int()
      .positive('A valid employeeId is required.'),
    actionType: z.enum(followupActionValues),
    notes: z
      .string()
      .trim()
      .min(3, 'Follow-up notes must be at least 3 characters.')
      .max(1000, 'Follow-up notes must not exceed 1000 characters.'),
    status: z.enum(followupStatusValues).optional().default('planned'),
  })
  .strict();

export const updateFollowupSchema = z
  .object({
    actionType: z.enum(followupActionValues).optional(),
    notes: z
      .string()
      .trim()
      .min(3, 'Follow-up notes must be at least 3 characters.')
      .max(1000, 'Follow-up notes must not exceed 1000 characters.')
      .optional(),
    status: z.enum(followupStatusValues).optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update a workload follow-up.',
  });

export const workloadAnalyticsQuerySchema = z.object({
  weekStartDate: dateStringSchema.optional(),
});
