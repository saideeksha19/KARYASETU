import { z } from 'zod';
import { createMilestoneInputSchema } from './growth.ts';

export const opportunityTypeValues = ['role', 'project', 'mentorship'] as const;
export const opportunityStatusValues = ['open', 'filled', 'closed'] as const;
export const requirementTypeValues = ['required', 'preferred'] as const;

const dateStringSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format.')
  .refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Date must be a valid calendar date.',
  });

const optionalNullableDateStringSchema = dateStringSchema.nullable().optional();

export const opportunityIdParamSchema = z.object({
  id: z.coerce
    .number()
    .int()
    .positive('Opportunity identifier must be a positive integer.'),
});

export const opportunitySkillRequirementSchema = z
  .object({
    skillId: z.coerce
      .number()
      .int()
      .positive('A valid skillId is required.'),
    minProficiency: z.coerce
      .number()
      .int('Minimum proficiency must be an integer between 1 and 5.')
      .min(1, 'Minimum proficiency must be at least 1.')
      .max(5, 'Minimum proficiency cannot exceed 5.'),
    requirementType: z
      .enum(requirementTypeValues)
      .optional()
      .default('required'),
  })
  .strict();

function hasUniqueSkillIds(
  skills: Array<{ skillId: number }> | undefined
): boolean {
  if (!skills) return true;
  const seen = new Set<number>();
  for (const s of skills) {
    if (seen.has(s.skillId)) return false;
    seen.add(s.skillId);
  }
  return true;
}

export const listOpportunitiesQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  departmentId: z.coerce.number().int().positive().optional(),
  opportunityType: z.enum(opportunityTypeValues).optional(),
  status: z.enum(opportunityStatusValues).optional(),
  availableOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  skillId: z.coerce.number().int().positive().optional(),
  sortBy: z
    .enum([
      'createdAt',
      'title',
      'startDate',
      'weeklyHoursRequired',
      'status',
      'opportunityType',
    ])
    .optional()
    .default('createdAt'),
  sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(20),
});

export const createOpportunitySchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, 'Opportunity title must be at least 3 characters.')
      .max(160, 'Opportunity title must not exceed 160 characters.'),
    opportunityType: z.enum(opportunityTypeValues),
    departmentId: z.coerce
      .number()
      .int()
      .positive('A valid departmentId is required.'),
    description: z
      .string()
      .trim()
      .min(10, 'Description must be at least 10 characters.')
      .max(2000, 'Description must not exceed 2000 characters.'),
    weeklyHoursRequired: z.coerce
      .number()
      .int('Weekly hours required must be an integer.')
      .min(1, 'Weekly hours required must be at least 1 hour.')
      .max(60, 'Weekly hours required cannot exceed 60 hours.'),
    startDate: optionalNullableDateStringSchema,
    status: z.enum(opportunityStatusValues).optional().default('open'),
    skills: z
      .array(opportunitySkillRequirementSchema)
      .max(25, 'An opportunity may define at most 25 skill requirements.')
      .optional()
      .default([]),
  })
  .strict()
  .refine((data) => hasUniqueSkillIds(data.skills), {
    message: 'Duplicate skillId entries are not allowed in opportunity skills.',
    path: ['skills'],
  });

export const updateOpportunitySchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(3, 'Opportunity title must be at least 3 characters.')
      .max(160, 'Opportunity title must not exceed 160 characters.')
      .optional(),
    opportunityType: z.enum(opportunityTypeValues).optional(),
    departmentId: z.coerce.number().int().positive().optional(),
    description: z
      .string()
      .trim()
      .min(10, 'Description must be at least 10 characters.')
      .max(2000, 'Description must not exceed 2000 characters.')
      .optional(),
    weeklyHoursRequired: z.coerce
      .number()
      .int('Weekly hours required must be an integer.')
      .min(1, 'Weekly hours required must be at least 1 hour.')
      .max(60, 'Weekly hours required cannot exceed 60 hours.')
      .optional(),
    startDate: optionalNullableDateStringSchema,
    status: z.enum(opportunityStatusValues).optional(),
    skills: z
      .array(opportunitySkillRequirementSchema)
      .max(25, 'An opportunity may define at most 25 skill requirements.')
      .optional(),
  })
  .strict()
  .refine((data) => hasUniqueSkillIds(data.skills), {
    message: 'Duplicate skillId entries are not allowed in opportunity skills.',
    path: ['skills'],
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update an opportunity.',
  });

export const opportunityMatchesQuerySchema = z.object({
  employeeId: z.coerce.number().int().positive().optional(),
  departmentId: z.coerce.number().int().positive().optional(),
  opportunityId: z.coerce.number().int().positive().optional(),
  opportunityType: z.enum(opportunityTypeValues).optional(),
  minScore: z.coerce
    .number()
    .min(0, 'Minimum score cannot be negative.')
    .max(100, 'Minimum score cannot exceed 100.')
    .optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(20),
});

export const convertGapToGoalSchema = z
  .object({
    employeeId: z.coerce.number().int().positive().optional(),
    skillId: z.coerce
      .number()
      .int()
      .positive('A valid skillId is required.'),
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
    dueDate: optionalNullableDateStringSchema,
    milestones: z.array(createMilestoneInputSchema).max(20).optional(),
  })
  .strict();
