import { z } from 'zod';
import { paginationQuerySchema, uuidSchema } from '../../shared/validators/common';

export function normalizePhoneValue(raw: string): string {
  const trimmed = raw.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  return hasPlus ? `+${digits}` : digits;
}

const dateOnlySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

const dobSchema = dateOnlySchema.refine((val) => {
  const parsed = new Date(`${val}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed <= new Date();
}, 'Date of birth cannot be in the future');

const optionalEmailSchema = z
  .union([z.string().trim().email('Invalid email format').max(320), z.literal(''), z.null()])
  .transform((val) => (val && val.length > 0 ? val.toLowerCase() : null));

const optionalTrimmedText = (max: number) =>
  z
    .union([z.string().trim().max(max), z.null()])
    .transform((val) => (val && val.length > 0 ? val : null));

const optionalPhoneSchema = z
  .union([z.string().trim().max(32), z.null()])
  .transform((val) => {
    if (!val) return null;
    const normalized = normalizePhoneValue(val);
    return normalized.length > 0 ? normalized : null;
  })
  .refine(
    (val) => val === null || /^\+?\d{7,15}$/.test(val),
    'Phone number must contain 7 to 15 digits (optional leading +)',
  );

export const PATIENT_GENDERS = ['Female', 'Male', 'Other', 'Prefer not to say'] as const;

const optionalGenderSchema = z
  .union([z.enum(PATIENT_GENDERS), z.literal(''), z.null()])
  .transform((val) => (val && val.length > 0 ? val : null));

export const patientListQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  gender: z.string().trim().max(32).optional(),
  status: z.enum(['active', 'archived', 'all']).default('active'),
  sortBy: z.enum(['created_at', 'updated_at', 'full_name', 'patient_code']).default('updated_at'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
  doctorId: uuidSchema.optional(),
  primaryDoctorId: uuidSchema.optional(),
  createdFrom: dateOnlySchema.optional(),
  createdTo: dateOnlySchema.optional(),
});

export const createPatientSchema = z.object({
  fullName: z.string().trim().min(2, 'Patient full name must be at least 2 characters').max(255),
  phone: optionalPhoneSchema.optional(),
  email: optionalEmailSchema.optional(),
  gender: optionalGenderSchema.optional(),
  dateOfBirth: z
    .union([dobSchema, z.literal(''), z.null()])
    .optional()
    .transform((v) => v || null),
  addressLine: optionalTrimmedText(1000).optional(),
  address: optionalTrimmedText(1000).optional(),
  city: optionalTrimmedText(120).optional(),
  state: optionalTrimmedText(120).optional(),
  postalCode: optionalTrimmedText(32).optional(),
  country: optionalTrimmedText(100).optional(),
  emergencyContactName: optionalTrimmedText(255).optional(),
  emergencyContactPhone: optionalPhoneSchema.optional(),
  notes: optionalTrimmedText(2000).optional(),
  primaryDoctorId: uuidSchema.optional(),
});

export const updatePatientSchema = z.object({
  fullName: z.string().trim().min(2, 'Patient full name must be at least 2 characters').max(255).optional(),
  phone: optionalPhoneSchema.optional(),
  email: optionalEmailSchema.optional(),
  gender: optionalGenderSchema.optional(),
  dateOfBirth: z
    .union([dobSchema, z.literal(''), z.null()])
    .optional()
    .transform((v) => (v === undefined ? undefined : v || null)),
  addressLine: optionalTrimmedText(1000).optional(),
  address: optionalTrimmedText(1000).optional(),
  city: optionalTrimmedText(120).optional(),
  state: optionalTrimmedText(120).optional(),
  postalCode: optionalTrimmedText(32).optional(),
  country: optionalTrimmedText(100).optional(),
  emergencyContactName: optionalTrimmedText(255).optional(),
  emergencyContactPhone: optionalPhoneSchema.optional(),
  notes: optionalTrimmedText(2000).optional(),
});

export const assignDoctorSchema = z.object({
  doctorId: uuidSchema,
});

export const patientAuditQuerySchema = paginationQuerySchema;
