import { z } from 'zod';
import { paginationQuerySchema, uuidSchema } from '../../shared/validators/common';

const dateOnlySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

const optionalText = (max: number) =>
  z
    .union([z.string().trim().max(max), z.null()])
    .transform((val) => (val && val.length > 0 ? val : null));

export const visitListQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  patientId: uuidSchema.optional(),
  doctorId: uuidSchema.optional(),
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
});

export const completeAppointmentSchema = z.object({
  summary: optionalText(4000).optional(),
});

export const updateVisitSummarySchema = z.object({
  summary: optionalText(4000),
});
