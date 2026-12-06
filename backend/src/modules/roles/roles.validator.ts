import { z } from 'zod';
import { uuidSchema } from '../../shared/validators/common';

export const createRoleSchema = z.object({
  name: z.string().trim().min(2, 'Role name must be at least 2 characters').max(120),
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(/^[A-Z0-9_]+$/, 'Slug must contain uppercase letters, numbers, or underscores only')
    .optional(),
  description: z.string().trim().max(500).nullable().optional(),
});

export const updateRoleSchema = z.object({
  name: z.string().trim().min(2, 'Role name must be at least 2 characters').max(120).optional(),
  description: z.string().trim().max(500).nullable().optional(),
});

export const replaceRolePermissionsSchema = z.object({
  permissionIds: z.array(uuidSchema).max(200),
});
