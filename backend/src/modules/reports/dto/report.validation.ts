import { z } from 'zod';

export const reportQuerySchema = z.object({
  query: z
    .object({
      period: z.enum(['day', 'week', 'year']),
    })
    .strict(),
});

export type ReportPeriod = z.infer<typeof reportQuerySchema>['query']['period'];
