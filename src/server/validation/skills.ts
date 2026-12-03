import { z } from 'zod';

export const skillCategoryValues = [
  'Engineering',
  'Product',
  'Design',
  'Data',
  'Leadership',
  'Operations',
] as const;

export const skillIdParamSchema = z.object({
  id: z.coerce.number().int().positive('Skill identifier must be a positive integer.'),
});

export const employeeSkillParamsSchema = z.object({
  id: z.coerce.number().int().positive('Employee identifier must be a positive integer.'),
  skillId: z.coerce.number().int().positive('Skill identifier must be a positive integer.'),
});

export const deptSkillParamsSchema = z.object({
  id: z.coerce.number().int().positive('Department identifier must be a positive integer.'),
  skillId: z.coerce.number().int().positive('Skill identifier must be a positive integer.'),
});

export const listSkillsQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  category: z.enum(skillCategoryValues).optional(),
  sortBy: z.enum(['name', 'category', 'createdAt']).optional().default('name'),
  sortOrder: z.enum(['asc', 'desc']).optional().default('asc'),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(25),
});

export const createSkillSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Skill name must be at least 2 characters.')
    .max(80, 'Skill name must not exceed 80 characters.'),
  category: z.enum(skillCategoryValues),
  description: z
    .string()
    .trim()
    .max(500, 'Skill description must not exceed 500 characters.')
    .optional()
    .default(''),
});

export const updateSkillSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Skill name must be at least 2 characters.')
      .max(80, 'Skill name must not exceed 80 characters.')
      .optional(),
    category: z.enum(skillCategoryValues).optional(),
    description: z
      .string()
      .trim()
      .max(500, 'Skill description must not exceed 500 characters.')
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided to update a skill.',
  });

export const assignEmployeeSkillSchema = z.object({
  skillId: z.coerce.number().int().positive('A valid skillId is required.'),
  proficiencyLevel: z.coerce
    .number()
    .int('Proficiency level must be an integer between 1 and 5.')
    .min(1, 'Proficiency level must be at least 1.')
    .max(5, 'Proficiency level cannot exceed 5.'),
  yearsExperience: z.coerce
    .number()
    .min(0, 'Years of experience cannot be negative.')
    .max(60, 'Years of experience cannot exceed 60.')
    .optional()
    .default(0),
});

export const updateEmployeeSkillSchema = z
  .object({
    proficiencyLevel: z.coerce
      .number()
      .int('Proficiency level must be an integer between 1 and 5.')
      .min(1, 'Proficiency level must be at least 1.')
      .max(5, 'Proficiency level cannot exceed 5.')
      .optional(),
    yearsExperience: z.coerce
      .number()
      .min(0, 'Years of experience cannot be negative.')
      .max(60, 'Years of experience cannot exceed 60.')
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide proficiencyLevel or yearsExperience to update.',
  });

export const createDepartmentSkillTargetSchema = z.object({
  skillId: z.coerce.number().int().positive('A valid skillId is required.'),
  targetProficiency: z.coerce
    .number()
    .int('Target proficiency must be an integer between 1 and 5.')
    .min(1, 'Target proficiency must be at least 1.')
    .max(5, 'Target proficiency cannot exceed 5.'),
  targetCoveragePct: z.coerce
    .number()
    .int('Target coverage percentage must be an integer between 0 and 100.')
    .min(0, 'Target coverage percentage cannot be below 0.')
    .max(100, 'Target coverage percentage cannot exceed 100.'),
});

export const updateDepartmentSkillTargetSchema = z
  .object({
    targetProficiency: z.coerce
      .number()
      .int('Target proficiency must be an integer between 1 and 5.')
      .min(1, 'Target proficiency must be at least 1.')
      .max(5, 'Target proficiency cannot exceed 5.')
      .optional(),
    targetCoveragePct: z.coerce
      .number()
      .int('Target coverage percentage must be an integer between 0 and 100.')
      .min(0, 'Target coverage percentage cannot be below 0.')
      .max(100, 'Target coverage percentage cannot exceed 100.')
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Provide targetProficiency or targetCoveragePct to update.',
  });
