import { z } from 'zod';
import { passwordInputSchema } from '../utils/crypto.ts';

export const userIdParamSchema = z.object({
  id: z.coerce.number().int().positive('Identifier must be a positive integer.'),
});

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Please provide a valid email address.')
  .max(254, 'Email address is too long.');

const fullNameSchema = z
  .string()
  .trim()
  .min(2, 'Full name must be at least 2 characters.')
  .max(100, 'Full name must not exceed 100 characters.');

export const roleSchema = z.enum(['admin', 'manager', 'employee']);

export const createAccountSchema = z.object({
  fullName: fullNameSchema,
  email: emailSchema,
  role: roleSchema,
  employeeId: z.number().int().positive().nullable().optional(),
  // When omitted, a one-time reset token is issued instead of a default password.
  password: passwordInputSchema.optional(),
});

export const updateAccountSchema = z
  .object({
    fullName: fullNameSchema.optional(),
    role: roleSchema.optional(),
    employeeId: z.number().int().positive().nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided for update.',
  });

export const setAccountActiveSchema = z.object({
  isActive: z.boolean(),
});

export const listAccountsQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  role: roleSchema.optional(),
  isActive: z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => (value === undefined ? undefined : value === 'true')),
  page: z.coerce.number().int().min(1).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(20),
});

export const completePasswordResetSchema = z.object({
  token: z
    .string()
    .trim()
    .min(32, 'Reset token is invalid.')
    .max(200, 'Reset token is invalid.'),
  newPassword: passwordInputSchema,
});

export type CreateAccountInput = z.infer<typeof createAccountSchema>;
export type UpdateAccountInput = z.infer<typeof updateAccountSchema>;
