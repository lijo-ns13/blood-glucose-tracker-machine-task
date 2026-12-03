import { z } from 'zod';

const today = (): string => new Date().toISOString().slice(0, 10);

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  if (Number(value.slice(0, 4)) < 1900) {
    return false;
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

const dateSchema = z
  .string()
  .refine(isCalendarDate, 'Date must be a valid calendar date in YYYY-MM-DD format.')
  .refine((value) => value <= today(), 'Future dates are not allowed.')
  .transform((value) => new Date(`${value}T00:00:00.000Z`));

const pageSchema = z
  .string()
  .regex(/^[1-9]\d*$/, 'Page must be a positive integer.')
  .transform(Number)
  .pipe(z.number().int().safe().positive('Page must be a positive integer.'));

const limitSchema = z
  .string()
  .regex(/^[1-9]\d*$/, 'Limit must be a positive integer.')
  .transform(Number)
  .pipe(
    z
      .number()
      .int()
      .safe()
      .min(1, 'Limit must be at least 1.')
      .max(100, 'Limit must not exceed 100.'),
  );

const monthSchema = z
  .string()
  .regex(/^\d{1,2}$/, 'Month must be an integer between 1 and 12.')
  .transform(Number)
  .pipe(
    z
      .number()
      .int()
      .min(1, 'Month must be between 1 and 12.')
      .max(12, 'Month must be between 1 and 12.'),
  );

const currentYear = new Date().getUTCFullYear();
const yearSchema = z
  .string()
  .regex(/^\d{4}$/, 'Year must be a four-digit year.')
  .transform(Number)
  .pipe(
    z
      .number()
      .int()
      .min(1900, 'Year must be 1900 or later.')
      .max(currentYear, 'Future years are not allowed.'),
  );

export const readingListQuerySchema = z
  .object({
    query: z
      .object({
        page: pageSchema.optional().transform((page) => page ?? 1),
        limit: limitSchema.optional().transform((limit) => limit ?? 10),
        date: dateSchema.optional(),
        startDate: dateSchema.optional(),
        endDate: dateSchema.optional(),
        month: monthSchema.optional(),
        year: yearSchema.optional(),
        slot: z.enum(['MORNING', 'AFTER_BREAKFAST', 'AFTER_LUNCH', 'AFTER_DINNER']).optional(),
        sortBy: z.enum(['date']).optional().default('date'),
        sortOrder: z.enum(['asc', 'desc']).optional().default('desc'),
      })
      .strict(),
    body: z.unknown().optional(),
    params: z.unknown().optional(),
  })
  .superRefine(({ query }, context) => {
    const hasDateRange = query.startDate !== undefined || query.endDate !== undefined;
    const hasCompleteDateRange = query.startDate !== undefined && query.endDate !== undefined;
    const hasMonthYear = query.month !== undefined || query.year !== undefined;
    const hasCompleteMonthYear = query.month !== undefined && query.year !== undefined;

    if (hasDateRange && !hasCompleteDateRange) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['query', query.startDate === undefined ? 'startDate' : 'endDate'],
        message: 'Both startDate and endDate are required for a date range.',
      });
    }

    if (hasMonthYear && !hasCompleteMonthYear) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['query', query.month === undefined ? 'month' : 'year'],
        message: 'Both month and year are required for month filtering.',
      });
    }

    if (query.page - 1 > Math.floor(Number.MAX_SAFE_INTEGER / query.limit)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['query', 'page'],
        message: 'Page and limit produce an unsupported pagination offset.',
      });
    }

    if (query.date !== undefined && (hasDateRange || hasMonthYear)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['query', 'date'],
        message: 'date cannot be combined with a date range or month/year filter.',
      });
    }

    if (hasDateRange && hasMonthYear) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['query', 'month'],
        message: 'Month/year filtering cannot be combined with a date range.',
      });
    }

    if (
      query.startDate !== undefined &&
      query.endDate !== undefined &&
      query.startDate > query.endDate
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['query', 'startDate'],
        message: 'startDate must be on or before endDate.',
      });
    }

    if (
      query.month !== undefined &&
      query.year !== undefined &&
      query.year === currentYear &&
      query.month > new Date().getUTCMonth() + 1
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['query', 'month'],
        message: 'Future month ranges are not allowed.',
      });
    }
  })
  .transform(({ query }) => query);

export type ReadingListQuery = z.infer<typeof readingListQuerySchema>;
