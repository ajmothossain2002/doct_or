import { z } from 'zod';
import { paginationQuerySchema, uuidSchema } from '../../shared/validators/common';

export const APPOINTMENT_STATUSES = [
  'SCHEDULED',
  'CONFIRMED',
  'COMPLETED',
  'CANCELLED',
  'NO_SHOW',
] as const;

export const MIN_APPOINTMENT_DURATION_MINUTES = 10;
export const MAX_APPOINTMENT_DURATION_MINUTES = 240;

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

export function timeToMinutes(timeStr: string): number {
  const parts = timeStr.split(':').map(Number);
  return (parts[0] ?? 0) * 60 + (parts[1] ?? 0);
}

export function minutesToTimeString(totalMinutes: number): string {
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:00`;
}

export function resolveEndTimeAndValidateDuration(
  startTime: string,
  endTime?: string,
  durationMinutes?: number,
): { endTime: string; error?: string } {
  const startMins = timeToMinutes(startTime);
  let resolvedEnd = endTime;

  if (!resolvedEnd && durationMinutes !== undefined) {
    const endMins = startMins + durationMinutes;
    if (endMins >= 24 * 60) {
      return { endTime: '', error: 'Appointment cannot extend past midnight.' };
    }
    resolvedEnd = minutesToTimeString(endMins);
  }

  if (!resolvedEnd) {
    return { endTime: '', error: 'Either endTime or durationMinutes is required.' };
  }

  const endMins = timeToMinutes(resolvedEnd);
  if (endMins <= startMins) {
    return { endTime: '', error: 'End time must be later than start time.' };
  }

  const diff = endMins - startMins;
  if (diff < MIN_APPOINTMENT_DURATION_MINUTES || diff > MAX_APPOINTMENT_DURATION_MINUTES) {
    return {
      endTime: '',
      error: `Appointment duration must be between ${MIN_APPOINTMENT_DURATION_MINUTES} and ${MAX_APPOINTMENT_DURATION_MINUTES} minutes.`,
    };
  }

  return { endTime: resolvedEnd };
}

export const appointmentListQuerySchema = paginationQuerySchema.extend({
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
  startDate: dateOnlySchema.optional(),
  endDate: dateOnlySchema.optional(),
  status: z.enum(APPOINTMENT_STATUSES).optional(),
  patientId: uuidSchema.optional(),
  doctorId: uuidSchema.optional(),
  search: z.string().trim().max(120).optional(),
  sortBy: z
    .enum(['appointment_date', 'created_at', 'status', 'appointment_code'])
    .default('appointment_date'),
  sortOrder: z.enum(['asc', 'desc']).default('asc'),
});

export const calendarEventsQuerySchema = z.object({
  from: dateOnlySchema,
  to: dateOnlySchema,
  view: z.enum(['month', 'week', 'day']).optional(),
  status: z.enum(APPOINTMENT_STATUSES).optional(),
  patientId: uuidSchema.optional(),
  doctorId: uuidSchema.optional(),
  search: z.string().trim().max(120).optional(),
});

export const availabilityQuerySchema = z.object({
  date: dateOnlySchema,
  startTime: timeSchema,
  endTime: timeSchema.optional(),
  durationMinutes: z.coerce
    .number()
    .int()
    .min(MIN_APPOINTMENT_DURATION_MINUTES)
    .max(MAX_APPOINTMENT_DURATION_MINUTES)
    .optional(),
  doctorId: uuidSchema.optional(),
  excludeAppointmentId: uuidSchema.optional(),
});

export const createAppointmentSchema = z
  .object({
    patientId: uuidSchema,
    doctorId: uuidSchema.optional(),
    appointmentDate: dateOnlySchema,
    startTime: timeSchema,
    endTime: timeSchema.optional(),
    durationMinutes: z.coerce
      .number()
      .int()
      .min(MIN_APPOINTMENT_DURATION_MINUTES)
      .max(MAX_APPOINTMENT_DURATION_MINUTES)
      .optional(),
    status: z.enum(['SCHEDULED', 'CONFIRMED']).default('SCHEDULED'),
    reason: optionalText(500).optional(),
    notes: optionalText(2000).optional(),
  })
  .superRefine((data, ctx) => {
    const check = resolveEndTimeAndValidateDuration(
      data.startTime,
      data.endTime,
      data.durationMinutes,
    );
    if (check.error) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: check.error,
        path: ['endTime'],
      });
    }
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
  .superRefine((data, ctx) => {
    if (data.startTime && data.endTime) {
      const check = resolveEndTimeAndValidateDuration(data.startTime, data.endTime);
      if (check.error) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: check.error,
          path: ['endTime'],
        });
      }
    }
  });

export const rescheduleAppointmentSchema = z
  .object({
    appointmentDate: dateOnlySchema,
    startTime: timeSchema,
    endTime: timeSchema.optional(),
    durationMinutes: z.coerce
      .number()
      .int()
      .min(MIN_APPOINTMENT_DURATION_MINUTES)
      .max(MAX_APPOINTMENT_DURATION_MINUTES)
      .optional(),
    reason: optionalText(500).optional(),
  })
  .superRefine((data, ctx) => {
    const check = resolveEndTimeAndValidateDuration(
      data.startTime,
      data.endTime,
      data.durationMinutes,
    );
    if (check.error) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: check.error,
        path: ['endTime'],
      });
    }
  });

export const cancelAppointmentSchema = z.object({
  cancellationReason: optionalText(500).optional(),
});

export const assignAppointmentDoctorSchema = z.object({
  doctorId: uuidSchema,
});

export const appointmentHistoryQuerySchema = paginationQuerySchema;
