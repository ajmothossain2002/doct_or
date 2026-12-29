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
export const MAX_BATCH_APPOINTMENT_DATES = 60;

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

export function expandScheduleDates(
  dates?: string[],
  dateRange?: { from: string; to: string; daysOfWeek?: number[] },
): { dates: string[]; error?: string } {
  const unique = new Set<string>();

  if (dates && dates.length > 0) {
    for (const d of dates) {
      unique.add(d);
    }
  }

  if (dateRange) {
    if (dateRange.to < dateRange.from) {
      return { dates: [], error: 'End date cannot be earlier than start date.' };
    }
    const [fy, fm, fd] = dateRange.from.split('-').map(Number);
    const [ty, tm, td] = dateRange.to.split('-').map(Number);
    const startUtc = Date.UTC(fy!, fm! - 1, fd!);
    const endUtc = Date.UTC(ty!, tm! - 1, td!);
    const totalDaysSpan = Math.floor((endUtc - startUtc) / 86_400_000) + 1;
    if (totalDaysSpan > 366) {
      return { dates: [], error: 'Date range span cannot exceed 366 days.' };
    }

    const allowedDays =
      dateRange.daysOfWeek && dateRange.daysOfWeek.length > 0
        ? new Set(dateRange.daysOfWeek)
        : null;

    for (let cursor = startUtc; cursor <= endUtc; cursor += 86_400_000) {
      const dt = new Date(cursor);
      if (allowedDays && !allowedDays.has(dt.getUTCDay())) {
        continue;
      }
      const iso = dt.toISOString().slice(0, 10);
      unique.add(iso);
      if (unique.size > MAX_BATCH_APPOINTMENT_DATES) {
        return {
          dates: [],
          error: `You can schedule at most ${MAX_BATCH_APPOINTMENT_DATES} dates in a single batch.`,
        };
      }
    }
  }

  const sorted = Array.from(unique).sort();
  if (sorted.length === 0) {
    return { dates: [], error: 'Select at least one valid appointment date.' };
  }
  if (sorted.length > MAX_BATCH_APPOINTMENT_DATES) {
    return {
      dates: [],
      error: `You can schedule at most ${MAX_BATCH_APPOINTMENT_DATES} dates in a single batch.`,
    };
  }
  return { dates: sorted };
}

export const batchAvailabilitySchema = z
  .object({
    dates: z.array(dateOnlySchema).min(1).max(MAX_BATCH_APPOINTMENT_DATES),
    startTime: timeSchema,
    endTime: timeSchema.optional(),
    durationMinutes: z.coerce
      .number()
      .int()
      .min(MIN_APPOINTMENT_DURATION_MINUTES)
      .max(MAX_APPOINTMENT_DURATION_MINUTES)
      .optional(),
    doctorId: uuidSchema.optional(),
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

export const createBatchAppointmentsSchema = z
  .object({
    patientId: uuidSchema,
    doctorId: uuidSchema.optional(),
    dates: z.array(dateOnlySchema).min(1).max(MAX_BATCH_APPOINTMENT_DATES).optional(),
    dateRange: z
      .object({
        from: dateOnlySchema,
        to: dateOnlySchema,
        daysOfWeek: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional(),
      })
      .optional(),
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
    skipConflicts: z.boolean().default(false),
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
    if ((!data.dates || data.dates.length === 0) && !data.dateRange) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide at least one date or a date range.',
        path: ['dates'],
      });
      return;
    }
    const expanded = expandScheduleDates(data.dates, data.dateRange);
    if (expanded.error) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: expanded.error,
        path: ['dates'],
      });
    }
  });
