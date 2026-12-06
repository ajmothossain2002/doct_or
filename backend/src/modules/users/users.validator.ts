import { z } from 'zod';
import { paginationQuerySchema, uuidSchema } from '../../shared/validators/common';

const doctorProfileInputSchema = z.object({
  doctorCode: z.string().trim().min(2).max(64),
  specialization: z.string().trim().max(255).nullable().optional(),
  qualification: z.string().trim().max(255).nullable().optional(),
  registrationNumber: z.string().trim().max(128).nullable().optional(),
});

export const userListQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  status: z.enum(['all', 'active', 'inactive']).default('all'),
  roleSlug: z.string().trim().max(80).optional(),
});

export const createUserSchema = z.object({
  email: z.string().trim().email('Valid email is required').max(320),
  phone: z.string().trim().min(6).max(32).nullable().optional(),
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(255),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  isActive: z.boolean().default(true),
  isVerified: z.boolean().default(false),
  roleIds: z.array(uuidSchema).min(1, 'At least one role must be assigned'),
  doctorProfile: doctorProfileInputSchema.nullable().optional(),
});

export const updateUserSchema = z.object({
  email: z.string().trim().email('Valid email is required').max(320).optional(),
  phone: z.string().trim().min(6).max(32).nullable().optional(),
  fullName: z.string().trim().min(2).max(255).optional(),
  isVerified: z.boolean().optional(),
  doctorProfile: doctorProfileInputSchema.nullable().optional(),
});

export const updateUserStatusSchema = z.object({
  isActive: z.boolean(),
});

export const replaceUserRolesSchema = z.object({
  roleIds: z.array(uuidSchema).min(1, 'At least one role must be assigned'),
});
