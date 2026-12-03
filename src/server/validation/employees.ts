import { z } from 'zod';

export const idParamSchema = z.object({
  id: z.coerce.number().int().positive('Identifier must be a positive integer.'),
});

export const createDepartmentSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, 'Department name must be at least 2 characters.')
    .max(80, 'Department name must not exceed 80 characters.'),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      /^[A-Z0-9]{2,10}$/,
      'Department code must be 2–10 uppercase alphanumeric characters.'
    ),
  description: z
    .string()
    .trim()
    .max(500, 'Description must not exceed 500 characters.')
    .optional()
    .default(''),
});

export const updateDepartmentSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, 'Department name must be at least 2 characters.')
      .max(80, 'Department name must not exceed 80 characters.')
      .optional(),
    code: z
      .string()
      .trim()
      .toUpperCase()
      .regex(
        /^[A-Z0-9]{2,10}$/,
        'Department code must be 2–10 uppercase alphanumeric characters.'
      )
      .optional(),
    description: z
      .string()
      .trim()
      .max(500, 'Description must not exceed 500 characters.')
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update.',
  });

const dateStringSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format.')
  .refine((val) => !Number.isNaN(Date.parse(val)), {
    message: 'Date must be a valid calendar date.',
  });

export const employeeCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^KS-[A-Z0-9]{3,16}$/,
    'Employee code must start with KS- followed by 3–16 alphanumeric characters.'
  );

export const createEmployeeSchema = z.object({
  employeeCode: employeeCodeSchema.optional(),
  fullName: z
    .string()
    .trim()
    .min(2, 'Full name must be at least 2 characters.')
    .max(120, 'Full name must not exceed 120 characters.'),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Please provide a valid work email address.')
    .max(254, 'Email address is too long.'),
  phone: z
    .string()
    .trim()
    .max(30, 'Phone number must not exceed 30 characters.')
    .optional()
    .default(''),
  location: z
    .string()
    .trim()
    .max(100, 'Location must not exceed 100 characters.')
    .optional()
    .default(''),
  departmentId: z.coerce
    .number()
    .int()
    .positive('A valid department is required.'),
  designation: z
    .string()
    .trim()
    .min(2, 'Job designation must be at least 2 characters.')
    .max(120, 'Job designation must not exceed 120 characters.'),
  joiningDate: dateStringSchema,
  employmentStatus: z
    .enum(['active', 'on_leave'])
    .optional()
    .default('active'),
  weeklyCapacityHours: z.coerce
    .number()
    .int()
    .min(1, 'Weekly capacity must be at least 1 hour.')
    .max(80, 'Weekly capacity cannot exceed 80 hours.')
    .optional()
    .default(40),
  avatarUrl: z
    .string()
    .trim()
    .max(500, 'Avatar URL is too long.')
    .nullable()
    .optional()
    .default(null),
  bio: z
    .string()
    .trim()
    .max(1000, 'Biography must not exceed 1000 characters.')
    .optional()
    .default(''),
});

export const updateEmployeeSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, 'Full name must be at least 2 characters.')
      .max(120, 'Full name must not exceed 120 characters.')
      .optional(),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .email('Please provide a valid work email address.')
      .max(254, 'Email address is too long.')
      .optional(),
    phone: z
      .string()
      .trim()
      .max(30, 'Phone number must not exceed 30 characters.')
      .optional(),
    location: z
      .string()
      .trim()
      .max(100, 'Location must not exceed 100 characters.')
      .optional(),
    departmentId: z.coerce
      .number()
      .int()
      .positive('Department must be a positive integer.')
      .optional(),
    designation: z
      .string()
      .trim()
      .min(2, 'Job designation must be at least 2 characters.')
      .max(120, 'Job designation must not exceed 120 characters.')
      .optional(),
    joiningDate: dateStringSchema.optional(),
    employmentStatus: z.enum(['active', 'on_leave']).optional(),
    weeklyCapacityHours: z.coerce
      .number()
      .int()
      .min(1, 'Weekly capacity must be at least 1 hour.')
      .max(80, 'Weekly capacity cannot exceed 80 hours.')
      .optional(),
    avatarUrl: z
      .string()
      .trim()
      .max(500, 'Avatar URL is too long.')
      .nullable()
      .optional(),
    bio: z
      .string()
      .trim()
      .max(1000, 'Biography must not exceed 1000 characters.')
      .optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update.',
  });

export const archiveActionSchema = z.object({
  reason: z
    .string()
    .trim()
    .max(300, 'Reason must not exceed 300 characters.')
    .optional()
    .default(''),
});

export const permanentDeleteEmployeeSchema = z.object({
  confirmEmployeeCode: z
    .string()
    .trim()
    .toUpperCase()
    .min(1, 'Exact employee code confirmation is required for permanent deletion.'),
});

export const listEmployeesQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  departmentId: z.coerce.number().int().positive().optional(),
  status: z.enum(['active', 'on_leave', 'archived', 'all']).optional(),
  includeArchived: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  designation: z.string().trim().max(120).optional(),
  sortBy: z
    .enum([
      'employeeCode',
      'fullName',
      'joiningDate',
      'department',
      'designation',
      'status',
      'createdAt',
    ])
    .optional()
    .default('employeeCode'),
  sortOrder: z.enum(['asc', 'desc']).optional().default('asc'),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(10),
});
