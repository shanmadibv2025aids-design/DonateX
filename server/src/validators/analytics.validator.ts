import { z } from 'zod';

const isoDatePattern = /^\d{4}-\d{2}-\d{2}(T.*)?$/;

export const analyticsQuerySchema = z
  .object({
    range: z.enum(['7d', '30d', '90d', '6m', '1y', 'all']).optional().default('6m'),
    startDate: z
      .string()
      .trim()
      .regex(isoDatePattern, 'Invalid startDate format (expected YYYY-MM-DD)')
      .optional(),
    endDate: z
      .string()
      .trim()
      .regex(isoDatePattern, 'Invalid endDate format (expected YYYY-MM-DD)')
      .optional(),
    category: z.string().trim().max(80).optional(),
  })
  .refine(
    (data) => {
      if (data.startDate && data.endDate) {
        return new Date(data.startDate).getTime() <= new Date(data.endDate).getTime();
      }
      return true;
    },
    { message: 'startDate must be earlier than or equal to endDate', path: ['startDate'] }
  );

export const reportExportQuerySchema = analyticsQuerySchema.and(
  z.object({
    dataset: z.enum(['donations', 'requests', 'distributions']).optional().default('donations'),
  })
);

export type AnalyticsQueryInput = z.infer<typeof analyticsQuerySchema>;
export type ReportExportQueryInput = z.infer<typeof reportExportQuerySchema>;
