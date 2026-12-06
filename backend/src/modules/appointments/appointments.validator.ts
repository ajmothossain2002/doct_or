import { z } from 'zod';
import { uuidSchema } from '../../shared/validators/common';

export const APPOINTMENT_STATUSES = [
  'SCHEDULED',
  'CONFIRMED',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
] as const;

const dateOnlySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

const timeSchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'Time must be in HH:MM or HH:MM:SS format')
  .transform((val) => (val.length === 5 ? `${val}:00` : val));

const optionalText = (max: number) =>
  z
    .union([z.string().trim().max(max), z.null()])
    .transform((val) => (val && val.length > 0 ? val : null));

export const appointmentListQuerySchema = z.object({
  startDate: dateOnlySchema.optional(),
  endDate: dateOnlySchema.optional(),
  status: z.enum(APPOINTMENT_STATUSES).optional(),
  patientId: uuidSchema.optional(),
  doctorId: uuidSchema.optional(),
});

export const createAppointmentSchema = z
  .object({
    patientId: uuidSchema,
    doctorId: uuidSchema.optional(),
    appointmentDate: dateOnlySchema,
    startTime: timeSchema,
    endTime: timeSchema,
    status: z.enum(['SCHEDULED', 'CONFIRMED']).default('SCHEDULED'),
    reason: optionalText(500).optional(),
    notes: optionalText(2000).optional(),
  })
  .refine((data) => data.endTime > data.startTime, {
    message: 'End time must be later than start time.',
    path: ['endTime'],
  });

export const updateAppointmentSchema = z
  .object({
    appointmentDate: dateOnlySchema.optional(),
    startTime: timeSchema.optional(),
    endTime: timeSchema.optional(),
    status: z.enum(APPOINTMENT_STATUSES).optional(),
    reason: optionalText(500).optional(),
    notes: optionalText(2000).optional(),
  })
  .refine(
    (data) => {
      if (data.startTime && data.endTime) {
        return data.endTime > data.startTime;
      }
      return true;
    },
    {
      message: 'End time must be later than start time.',
      path: ['endTime'],
    },
  );
