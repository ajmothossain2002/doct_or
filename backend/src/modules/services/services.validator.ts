import { z } from 'zod';
import { paginationQuerySchema, uuidSchema } from '../../shared/validators/common';

const pricePerDaySchema = z.coerce
  .number()
  .finite('Price per day must be a valid number')
  .min(0, 'Price per day cannot be negative')
  .max(10_000_000, 'Price per day exceeds maximum limit');

const optionalText = (max: number) =>
  z
    .union([z.string().trim().max(max), z.null()])
    .transform((val) => (val && val.length > 0 ? val : null));

export const serviceListQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  status: z.enum(['active', 'deleted', 'all']).default('active'),
  activeOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  doctorId: uuidSchema.optional(),
  sortBy: z
    .enum(['updated_at', 'created_at', 'name', 'price_per_day', 'service_code'])
    .default('updated_at'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const createServiceSchema = z.object({
  name: z.string().trim().min(2, 'Service name must be at least 2 characters').max(200),
  description: optionalText(1500).optional(),
  pricePerDay: pricePerDaySchema,
  doctorId: uuidSchema.nullable().optional(),
  isActive: z.boolean().default(true),
});

export const updateServiceSchema = z.object({
  name: z.string().trim().min(2, 'Service name must be at least 2 characters').max(200).optional(),
  description: optionalText(1500).optional(),
  pricePerDay: pricePerDaySchema.optional(),
  isActive: z.boolean().optional(),
});
