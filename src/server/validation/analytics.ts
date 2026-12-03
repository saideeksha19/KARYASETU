import { z } from 'zod';

const dateStringSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format.')
  .refine(
    (val) => {
      const parsed = new Date(`${val}T00:00:00.000Z`);
      return (
        !Number.isNaN(parsed.getTime()) &&
        parsed.toISOString().slice(0, 10) === val
      );
    },
    {
      message: 'Date must be a valid calendar date.',
    }
  );

export const overviewAnalyticsQuerySchema = z
  .object({
    departmentId: z.coerce
      .number()
      .int()
      .positive('Department identifier must be a positive integer.')
      .optional(),
    fromDate: dateStringSchema.optional(),
    toDate: dateStringSchema.optional(),
    weekStartDate: dateStringSchema.optional(),
  })
  .refine(
    (data) =>
      !data.fromDate || !data.toDate || data.fromDate <= data.toDate,
    {
      message: 'fromDate must be earlier than or equal to toDate.',
      path: ['fromDate'],
    }
  );

export type OverviewAnalyticsQuery = z.infer<typeof overviewAnalyticsQuerySchema>;
