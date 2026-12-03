import { z } from 'zod';

const readingBody = z
  .object({
    date: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must use YYYY-MM-DD format.')
      .refine((value) => {
        const parsed = new Date(`${value}T00:00:00.000Z`);
        return (
          Number.isFinite(parsed.getTime()) &&
          parsed.toISOString().slice(0, 10) === value &&
          Number(value.slice(0, 4)) >= 1900
        );
      }, 'Date must be a valid calendar date.')
      .transform((value) => new Date(`${value}T00:00:00.000Z`)),
    slot: z.enum(['MORNING', 'AFTERNOON', 'EVENING', 'NIGHT']),
    value: z.number().int().min(40).max(600),
  })
  .strict();

export const createReadingSchema = z.object({
  body: readingBody,
});

export const updateReadingSchema = z.object({
  body: readingBody,
  params: z.object({
    id: z.string().uuid('Reading ID must be a valid UUID.'),
  }),
});

export const deleteReadingSchema = z.object({
  params: z.object({
    id: z.string().uuid('Reading ID must be a valid UUID.'),
  }),
});

export type ReadingWriteInput = z.infer<typeof readingBody>;
