import { z } from 'zod';

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number(value.slice(0, 4)) < 1900) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const dateSchema = z
  .string()
  .refine(isCalendarDate, 'Date must be a valid calendar date in YYYY-MM-DD format.')
  .refine(
    (value) => value <= new Date().toISOString().slice(0, 10),
    'Future dates are not allowed.',
  )
  .transform((value) => new Date(`${value}T00:00:00.000Z`));

const reportParametersSchema = z
  .object({
    period: z.enum(['day', 'week', 'month', 'year', 'custom']),
    startDate: dateSchema.optional(),
    endDate: dateSchema.optional(),
  })
  .strict()
  .superRefine((query, context) => {
    const hasStartDate = query.startDate !== undefined;
    const hasEndDate = query.endDate !== undefined;

    if (hasStartDate !== hasEndDate) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: [hasStartDate ? 'endDate' : 'startDate'],
        message: 'Both startDate and endDate are required.',
      });
    }

    if (query.period === 'custom' && !hasStartDate) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['startDate'],
        message: 'Custom reports require startDate and endDate.',
      });
    }

    if (
      query.startDate !== undefined &&
      query.endDate !== undefined &&
      query.startDate > query.endDate
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['startDate'],
        message: 'startDate must be on or before endDate.',
      });
    }
  });

export const reportQuerySchema = z.object({
  query: reportParametersSchema,
});

export type ReportQuery = z.infer<typeof reportQuerySchema>['query'];
export type ReportPeriod = ReportQuery['period'];
