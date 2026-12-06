import { z } from 'zod';
import { uuidSchema } from '../../shared/validators/common';

const dateOnlySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

export const dailyIncomeQuerySchema = z.object({
  startDate: dateOnlySchema.optional(),
  endDate: dateOnlySchema.optional(),
  doctorId: uuidSchema.optional(),
});

export const monthlyIncomeQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  doctorId: uuidSchema.optional(),
});
