import { z } from 'zod';
import { paginationQuerySchema, uuidSchema } from '../../shared/validators/common';

export const auditListQuerySchema = paginationQuerySchema.extend({
  module: z.string().trim().max(80).optional(),
  action: z.string().trim().max(80).optional(),
  entityType: z.string().trim().max(80).optional(),
  userId: uuidSchema.optional(),
  search: z.string().trim().max(120).optional(),
  startDate: z.string().trim().max(40).optional(),
  endDate: z.string().trim().max(40).optional(),
});
