import { withTransaction } from '../../config/database';
import { AppError } from '../../shared/errors/AppError';
import { auditService } from '../audit/audit.service';
import { RequestMeta } from '../auth/auth.types';
import { visitsRepository } from '../visits/visits.repository';
import { appointmentsRepository } from './appointments.repository';
import {
  AppointmentListFilter,
  AppointmentRecord,
  AppointmentStatus,
  CalendarEventsFilter,
} from './appointments.types';
import {
  expandScheduleDates,
  resolveEndTimeAndValidateDuration,
} from './appointments.validator';

export interface AppointmentActorScope {
  userId: string;
  canViewAll: boolean;
  canAssignDoctor: boolean;
  canReschedule: boolean;
  canCancel: boolean;
  canComplete: boolean;
  canMarkNoShow: boolean;
}

const ALLOWED_TRANSITIONS: Record<AppointmentStatus, AppointmentStatus[]> = {
  SCHEDULED: ['CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'],
  CONFIRMED: ['COMPLETED', 'CANCELLED', 'NO_SHOW'],
  COMPLETED: [],
  CANCELLED: [],
  NO_SHOW: [],
};

function safeScheduleSnapshot(appt: AppointmentRecord) {
  return {
    appointmentCode: appt.appointmentCode,
    patientId: appt.patientId,
    doctorId: appt.doctorId,
    appointmentDate: appt.appointmentDate,
    startTime: appt.startTime,
    endTime: appt.endTime,
    status: appt.status,
    reason: appt.reason,
    cancellationReason: appt.cancellationReason,
  };
}

function assertTransitionAllowed(current: AppointmentStatus, target: AppointmentStatus): void {
  if (current === target) return;
  if (!ALLOWED_TRANSITIONS[current].includes(target)) {
    throw new AppError(
      409,
      'INVALID_STATUS_TRANSITION',
      `Cannot transition appointment from ${current} to ${target}.`,
    );
  }
}

export class AppointmentsService {
  async listAppointments(filter: AppointmentListFilter, scope: AppointmentActorScope) {
    if (!scope.canViewAll && filter.doctorId && filter.doctorId !== scope.userId) {
      throw new AppError(403, 'FORBIDDEN', 'You are not authorized to filter across other doctors.');
    }

    const { items, total } = await appointmentsRepository.list({
      ...filter,
      scopedDoctorId: scope.canViewAll ? null : scope.userId,
    });

    return {
      items,
      meta: {
        page: filter.page,
        limit: filter.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / filter.limit),
      },
    };
  }

  async listCalendarEvents(filter: CalendarEventsFilter, scope: AppointmentActorScope) {
    if (!scope.canViewAll && filter.doctorId && filter.doctorId !== scope.userId) {
      throw new AppError(403, 'FORBIDDEN', 'You are not authorized to view another doctor’s calendar.');
    }

    return appointmentsRepository.listCalendarEvents({
      ...filter,
      scopedDoctorId: scope.canViewAll ? null : scope.userId,
    });
  }

  async checkAvailability(
    input: {
      date: string;
      startTime: string;
      endTime?: string;
      durationMinutes?: number;
      doctorId?: string;
      excludeAppointmentId?: string;
    },
    scope: AppointmentActorScope,
  ): Promise<{ available: boolean; endTime: string; message: string }> {
    if (!scope.canViewAll && input.doctorId && input.doctorId !== scope.userId) {
      throw new AppError(403, 'FORBIDDEN', 'You are not authorized to check another doctor’s availability.');
    }

    const resolved = resolveEndTimeAndValidateDuration(
      input.startTime,
      input.endTime,
      input.durationMinutes,
    );
    if (resolved.error) {
      throw new AppError(400, 'VALIDATION_ERROR', resolved.error);
    }

    const doctorId = scope.canViewAll ? (input.doctorId ?? scope.userId) : scope.userId;
    const overlaps = await appointmentsRepository.hasOverlappingSlot({
      doctorId,
      appointmentDate: input.date,
      startTime: input.startTime,
      endTime: resolved.endTime,
      excludeAppointmentId: input.excludeAppointmentId,
    });

    return {
      available: !overlaps,
      endTime: resolved.endTime,
      message: overlaps ? 'Slot conflicts with an existing appointment.' : 'Slot is available.',
    };
  }

  async checkBatchAvailability(
    input: {
      dates: string[];
      startTime: string;
      endTime?: string;
      durationMinutes?: number;
      doctorId?: string;
    },
    scope: AppointmentActorScope,
  ): Promise<{
    endTime: string;
    allAvailable: boolean;
    results: Array<{ date: string; available: boolean; message: string }>;
  }> {
    const canAssign = scope.canViewAll || scope.canAssignDoctor;
    if (!canAssign && input.doctorId && input.doctorId !== scope.userId) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'You are not authorized to check another doctor’s availability.',
      );
    }

    const resolved = resolveEndTimeAndValidateDuration(
      input.startTime,
      input.endTime,
      input.durationMinutes,
    );
    if (resolved.error) {
      throw new AppError(400, 'VALIDATION_ERROR', resolved.error);
    }

    const uniqueDates = Array.from(new Set(input.dates)).sort();
    const doctorId = canAssign ? (input.doctorId ?? scope.userId) : scope.userId;

    const results = await Promise.all(
      uniqueDates.map(async (date) => {
        const overlaps = await appointmentsRepository.hasOverlappingSlot({
          doctorId,
          appointmentDate: date,
          startTime: input.startTime,
          endTime: resolved.endTime,
        });
        return {
          date,
          available: !overlaps,
          message: overlaps ? 'Conflicts with an existing appointment.' : 'Available.',
        };
      }),
    );

    return {
      endTime: resolved.endTime,
      allAvailable: results.every((r) => r.available),
      results,
    };
  }

  async getAppointmentById(appointmentId: string, scope: AppointmentActorScope) {
    const appt = await appointmentsRepository.findById(appointmentId);
    if (!appt) {
      throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment record not found.');
    }
    if (!scope.canViewAll && appt.doctorId !== scope.userId) {
      throw new AppError(403, 'OWNERSHIP_FORBIDDEN', 'You are not authorized to access this appointment.');
    }
    return appt;
  }

  async createAppointment(
    input: {
      patientId: string;
      doctorId?: string;
      appointmentDate: string;
      startTime: string;
      endTime?: string;
      durationMinutes?: number;
      status: 'SCHEDULED' | 'CONFIRMED';
      reason?: string | null;
      notes?: string | null;
    },
    scope: AppointmentActorScope,
    meta: RequestMeta,
  ) {
    const canAssign = scope.canViewAll || scope.canAssignDoctor;
    if (!canAssign && input.doctorId && input.doctorId !== scope.userId) {
      throw new AppError(
        403,
        'OWNERSHIP_FORBIDDEN',
        'Doctors can only schedule appointments on their own calendar.',
      );
    }

    const resolved = resolveEndTimeAndValidateDuration(
      input.startTime,
      input.endTime,
      input.durationMinutes,
    );
    if (resolved.error) {
      throw new AppError(400, 'VALIDATION_ERROR', resolved.error);
    }

    return withTransaction(async (client) => {
      const patient = await appointmentsRepository.findPatientForScheduling(input.patientId, client);
      if (!patient) {
        throw new AppError(404, 'PATIENT_NOT_FOUND', 'Active patient record not found.');
      }

      if (!canAssign && patient.primaryDoctorId !== scope.userId) {
        throw new AppError(
          403,
          'OWNERSHIP_FORBIDDEN',
          'You cannot schedule appointments for another doctor’s patient.',
        );
      }

      const doctorId = canAssign ? (input.doctorId ?? patient.primaryDoctorId) : scope.userId;
      const doctorValid = await appointmentsRepository.verifyActiveDoctorUser(doctorId, client);
      if (!doctorValid) {
        throw new AppError(
          400,
          'INVALID_DOCTOR',
          'Target doctor must be an active user with the Doctor role.',
        );
      }

      await appointmentsRepository.acquireScheduleLock(doctorId, input.appointmentDate, client);
      const overlaps = await appointmentsRepository.hasOverlappingSlot(
        {
          doctorId,
          appointmentDate: input.appointmentDate,
          startTime: input.startTime,
          endTime: resolved.endTime,
        },
        client,
      );
      if (overlaps) {
        throw new AppError(
          409,
          'SCHEDULE_CONFLICT',
          'The selected time slot conflicts with an existing appointment.',
        );
      }

      const appointmentCode = await appointmentsRepository.generateNextAppointmentCode(client);

      const appointmentId = await appointmentsRepository.create(
        {
          appointmentCode,
          patientId: input.patientId,
          doctorId,
          appointmentDate: input.appointmentDate,
          startTime: input.startTime,
          endTime: resolved.endTime,
          status: input.status,
          reason: input.reason ?? null,
          notes: input.notes ?? null,
          actorId: scope.userId,
        },
        client,
      );

      const created = await appointmentsRepository.findById(appointmentId, client);

      await auditService.record({
        userId: scope.userId,
        action: 'APPOINTMENT_CREATED',
        module: 'calendar',
        entityType: 'appointment',
        entityId: appointmentId,
        newValues: safeScheduleSnapshot(created!),
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return created!;
    });
  }

  async createBatchAppointments(
    input: {
      patientId: string;
      doctorId?: string;
      dates?: string[];
      dateRange?: { from: string; to: string; daysOfWeek?: number[] };
      startTime: string;
      endTime?: string;
      durationMinutes?: number;
      status: 'SCHEDULED' | 'CONFIRMED';
      reason?: string | null;
      notes?: string | null;
      skipConflicts: boolean;
    },
    scope: AppointmentActorScope,
    meta: RequestMeta,
  ): Promise<{ created: AppointmentRecord[]; skippedDates: string[] }> {
    const canAssign = scope.canViewAll || scope.canAssignDoctor;
    if (!canAssign && input.doctorId && input.doctorId !== scope.userId) {
      throw new AppError(
        403,
        'OWNERSHIP_FORBIDDEN',
        'Doctors can only schedule appointments on their own calendar.',
      );
    }

    const resolved = resolveEndTimeAndValidateDuration(
      input.startTime,
      input.endTime,
      input.durationMinutes,
    );
    if (resolved.error) {
      throw new AppError(400, 'VALIDATION_ERROR', resolved.error);
    }

    const expanded = expandScheduleDates(input.dates, input.dateRange);
    if (expanded.error) {
      throw new AppError(400, 'VALIDATION_ERROR', expanded.error);
    }

    return withTransaction(async (client) => {
      const patient = await appointmentsRepository.findPatientForScheduling(input.patientId, client);
      if (!patient) {
        throw new AppError(404, 'PATIENT_NOT_FOUND', 'Active patient record not found.');
      }

      if (!canAssign && patient.primaryDoctorId !== scope.userId) {
        throw new AppError(
          403,
          'OWNERSHIP_FORBIDDEN',
          'You cannot schedule appointments for another doctor’s patient.',
        );
      }

      const doctorId = canAssign ? (input.doctorId ?? patient.primaryDoctorId) : scope.userId;
      const doctorValid = await appointmentsRepository.verifyActiveDoctorUser(doctorId, client);
      if (!doctorValid) {
        throw new AppError(
          400,
          'INVALID_DOCTOR',
          'Target doctor must be an active user with the Doctor role.',
        );
      }

      const availableDates: string[] = [];
      const conflictingDates: string[] = [];

      // Acquire per-doctor/per-date advisory locks in deterministic sorted order
      for (const date of expanded.dates) {
        await appointmentsRepository.acquireScheduleLock(doctorId, date, client);
        const overlaps = await appointmentsRepository.hasOverlappingSlot(
          {
            doctorId,
            appointmentDate: date,
            startTime: input.startTime,
            endTime: resolved.endTime,
          },
          client,
        );
        if (overlaps) {
          conflictingDates.push(date);
        } else {
          availableDates.push(date);
        }
      }

      if (conflictingDates.length > 0 && !input.skipConflicts) {
        throw new AppError(
          409,
          'SCHEDULE_CONFLICT',
          `The selected time slot conflicts on ${conflictingDates.length} date(s): ${conflictingDates.join(', ')}.`,
          { conflictingDates },
        );
      }

      if (availableDates.length === 0) {
        throw new AppError(
          409,
          'SCHEDULE_CONFLICT',
          'All selected dates conflict with existing appointments.',
          { conflictingDates },
        );
      }

      const createdList: AppointmentRecord[] = [];
      for (const date of availableDates) {
        const appointmentCode = await appointmentsRepository.generateNextAppointmentCode(client);
        const appointmentId = await appointmentsRepository.create(
          {
            appointmentCode,
            patientId: input.patientId,
            doctorId,
            appointmentDate: date,
            startTime: input.startTime,
            endTime: resolved.endTime,
            status: input.status,
            reason: input.reason ?? null,
            notes: input.notes ?? null,
            actorId: scope.userId,
          },
          client,
        );

        const created = await appointmentsRepository.findById(appointmentId, client);
        createdList.push(created!);

        await auditService.record({
          userId: scope.userId,
          action: 'APPOINTMENT_CREATED',
          module: 'calendar',
          entityType: 'appointment',
          entityId: appointmentId,
          newValues: safeScheduleSnapshot(created!),
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          client,
        });
      }

      return {
        created: createdList,
        skippedDates: conflictingDates,
      };
    });
  }

  async updateAppointment(
    appointmentId: string,
    input: {
      appointmentDate?: string;
      startTime?: string;
      endTime?: string;
      status?: AppointmentStatus;
      reason?: string | null;
      notes?: string | null;
    },
    scope: AppointmentActorScope,
    meta: RequestMeta,
  ) {
    return withTransaction(async (client) => {
      const existing = await appointmentsRepository.findById(appointmentId, client, true);
      if (!existing) {
        throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment record not found.');
      }

      if (!scope.canViewAll && existing.doctorId !== scope.userId) {
        throw new AppError(
          403,
          'OWNERSHIP_FORBIDDEN',
          'You are not authorized to modify this appointment.',
        );
      }

      if (input.status && input.status !== existing.status) {
        assertTransitionAllowed(existing.status, input.status);
        if (input.status === 'COMPLETED' && !scope.canComplete) {
          throw new AppError(403, 'FORBIDDEN', 'Missing permission to complete appointments.');
        }
        if (input.status === 'CANCELLED' && !scope.canCancel) {
          throw new AppError(403, 'FORBIDDEN', 'Missing permission to cancel appointments.');
        }
        if (input.status === 'NO_SHOW' && !scope.canMarkNoShow) {
          throw new AppError(403, 'FORBIDDEN', 'Missing permission to mark appointments as no-show.');
        }
      }

      const scheduleChanged = Boolean(
        (input.appointmentDate && input.appointmentDate !== existing.appointmentDate) ||
          (input.startTime && input.startTime !== existing.startTime) ||
          (input.endTime && input.endTime !== existing.endTime),
      );

      if (scheduleChanged) {
        if (!scope.canReschedule) {
          throw new AppError(403, 'FORBIDDEN', 'Missing permission to reschedule appointments.');
        }
        if (
          existing.status === 'CANCELLED' ||
          existing.status === 'COMPLETED' ||
          existing.status === 'NO_SHOW'
        ) {
          throw new AppError(
            409,
            'INVALID_STATUS_TRANSITION',
            `Cannot reschedule an appointment in ${existing.status} status.`,
          );
        }
      }

      const nextDate = input.appointmentDate ?? existing.appointmentDate;
      const nextStart = input.startTime ?? existing.startTime;
      const nextEnd = input.endTime ?? existing.endTime;
      const nextStatus = input.status ?? existing.status;

      const resolved = resolveEndTimeAndValidateDuration(nextStart, nextEnd);
      if (resolved.error) {
        throw new AppError(400, 'VALIDATION_ERROR', resolved.error);
      }

      if (nextStatus !== 'CANCELLED' && nextStatus !== 'NO_SHOW') {
        await appointmentsRepository.acquireScheduleLock(existing.doctorId, nextDate, client);
        const overlaps = await appointmentsRepository.hasOverlappingSlot(
          {
            doctorId: existing.doctorId,
            appointmentDate: nextDate,
            startTime: nextStart,
            endTime: resolved.endTime,
            excludeAppointmentId: appointmentId,
          },
          client,
        );
        if (overlaps) {
          throw new AppError(
            409,
            'SCHEDULE_CONFLICT',
            'The selected time slot conflicts with an existing appointment.',
          );
        }
      }

      await appointmentsRepository.update(
        appointmentId,
        {
          ...input,
          markCancelled: input.status === 'CANCELLED' && existing.status !== 'CANCELLED',
          actorId: scope.userId,
        },
        client,
      );

      let visitCreated: { id: string; visitCode: string } | null = null;
      if (input.status === 'COMPLETED' && existing.status !== 'COMPLETED') {
        const ensured = await visitsRepository.ensureVisitForCompletedAppointment(
          {
            appointmentId,
            patientId: existing.patientId,
            doctorId: existing.doctorId,
            actorId: scope.userId,
          },
          client,
        );
        if (ensured.created) {
          visitCreated = { id: ensured.visit.id, visitCode: ensured.visit.visitCode };
        }
      }

      const updated = await appointmentsRepository.findById(appointmentId, client);

      let action = 'APPOINTMENT_UPDATED';
      if (input.status === 'CANCELLED' && existing.status !== 'CANCELLED') {
        action = 'APPOINTMENT_CANCELLED';
      } else if (input.status === 'COMPLETED' && existing.status !== 'COMPLETED') {
        action = 'APPOINTMENT_COMPLETED';
      } else if (input.status === 'NO_SHOW' && existing.status !== 'NO_SHOW') {
        action = 'APPOINTMENT_NO_SHOW';
      } else if (scheduleChanged) {
        action = 'APPOINTMENT_RESCHEDULED';
      }

      await auditService.record({
        userId: scope.userId,
        action,
        module: 'calendar',
        entityType: 'appointment',
        entityId: appointmentId,
        oldValues: safeScheduleSnapshot(existing),
        newValues: safeScheduleSnapshot(updated!),
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      if (visitCreated) {
        await auditService.record({
          userId: scope.userId,
          action: 'VISIT_CREATED',
          module: 'visits',
          entityType: 'visit',
          entityId: visitCreated.id,
          newValues: {
            visitCode: visitCreated.visitCode,
            appointmentId,
            appointmentCode: existing.appointmentCode,
            patientId: existing.patientId,
            doctorId: existing.doctorId,
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          client,
        });
      }

      return updated!;
    });
  }

  async rescheduleAppointment(
    appointmentId: string,
    input: {
      appointmentDate: string;
      startTime: string;
      endTime?: string;
      durationMinutes?: number;
      reason?: string | null;
    },
    scope: AppointmentActorScope,
    meta: RequestMeta,
  ) {
    const resolved = resolveEndTimeAndValidateDuration(
      input.startTime,
      input.endTime,
      input.durationMinutes,
    );
    if (resolved.error) {
      throw new AppError(400, 'VALIDATION_ERROR', resolved.error);
    }

    return withTransaction(async (client) => {
      const existing = await appointmentsRepository.findById(appointmentId, client, true);
      if (!existing) {
        throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment record not found.');
      }

      if (!scope.canViewAll && existing.doctorId !== scope.userId) {
        throw new AppError(
          403,
          'OWNERSHIP_FORBIDDEN',
          'You are not authorized to reschedule this appointment.',
        );
      }

      if (existing.status !== 'SCHEDULED' && existing.status !== 'CONFIRMED') {
        throw new AppError(
          409,
          'INVALID_STATUS_TRANSITION',
          `Cannot reschedule an appointment in ${existing.status} status.`,
        );
      }

      await appointmentsRepository.acquireScheduleLock(
        existing.doctorId,
        input.appointmentDate,
        client,
      );
      const overlaps = await appointmentsRepository.hasOverlappingSlot(
        {
          doctorId: existing.doctorId,
          appointmentDate: input.appointmentDate,
          startTime: input.startTime,
          endTime: resolved.endTime,
          excludeAppointmentId: appointmentId,
        },
        client,
      );
      if (overlaps) {
        throw new AppError(
          409,
          'SCHEDULE_CONFLICT',
          'The selected time slot conflicts with an existing appointment.',
        );
      }

      await appointmentsRepository.update(
        appointmentId,
        {
          appointmentDate: input.appointmentDate,
          startTime: input.startTime,
          endTime: resolved.endTime,
          reason: input.reason,
          actorId: scope.userId,
        },
        client,
      );

      const updated = await appointmentsRepository.findById(appointmentId, client);

      await auditService.record({
        userId: scope.userId,
        action: 'APPOINTMENT_RESCHEDULED',
        module: 'calendar',
        entityType: 'appointment',
        entityId: appointmentId,
        oldValues: safeScheduleSnapshot(existing),
        newValues: safeScheduleSnapshot(updated!),
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return updated!;
    });
  }

  async cancelAppointment(
    appointmentId: string,
    cancellationReason: string | null | undefined,
    scope: AppointmentActorScope,
    meta: RequestMeta,
  ) {
    return withTransaction(async (client) => {
      const existing = await appointmentsRepository.findById(appointmentId, client, true);
      if (!existing) {
        throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment record not found.');
      }

      if (!scope.canViewAll && existing.doctorId !== scope.userId) {
        throw new AppError(
          403,
          'OWNERSHIP_FORBIDDEN',
          'You are not authorized to cancel this appointment.',
        );
      }

      assertTransitionAllowed(existing.status, 'CANCELLED');

      await appointmentsRepository.update(
        appointmentId,
        {
          status: 'CANCELLED',
          cancellationReason: cancellationReason ?? null,
          markCancelled: true,
          actorId: scope.userId,
        },
        client,
      );

      const updated = await appointmentsRepository.findById(appointmentId, client);

      await auditService.record({
        userId: scope.userId,
        action: 'APPOINTMENT_CANCELLED',
        module: 'calendar',
        entityType: 'appointment',
        entityId: appointmentId,
        oldValues: safeScheduleSnapshot(existing),
        newValues: safeScheduleSnapshot(updated!),
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return updated!;
    });
  }

  async transitionStatus(
    appointmentId: string,
    targetStatus: 'COMPLETED' | 'NO_SHOW',
    scope: AppointmentActorScope,
    meta: RequestMeta,
    options?: { summary?: string | null },
  ) {
    return withTransaction(async (client) => {
      const existing = await appointmentsRepository.findById(appointmentId, client, true);
      if (!existing) {
        throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment record not found.');
      }

      if (!scope.canViewAll && existing.doctorId !== scope.userId) {
        throw new AppError(
          403,
          'OWNERSHIP_FORBIDDEN',
          'You are not authorized to update this appointment.',
        );
      }

      if (existing.status === targetStatus) {
        throw new AppError(
          409,
          'INVALID_STATUS_TRANSITION',
          `Appointment is already in ${targetStatus} status.`,
        );
      }

      assertTransitionAllowed(existing.status, targetStatus);

      await appointmentsRepository.update(
        appointmentId,
        { status: targetStatus, actorId: scope.userId },
        client,
      );

      let visitCreated: { id: string; visitCode: string } | null = null;
      if (targetStatus === 'COMPLETED') {
        const ensured = await visitsRepository.ensureVisitForCompletedAppointment(
          {
            appointmentId,
            patientId: existing.patientId,
            doctorId: existing.doctorId,
            summary: options?.summary ?? null,
            actorId: scope.userId,
          },
          client,
        );
        if (ensured.created) {
          visitCreated = { id: ensured.visit.id, visitCode: ensured.visit.visitCode };
        }
      }

      const updated = await appointmentsRepository.findById(appointmentId, client);

      await auditService.record({
        userId: scope.userId,
        action: targetStatus === 'COMPLETED' ? 'APPOINTMENT_COMPLETED' : 'APPOINTMENT_NO_SHOW',
        module: 'calendar',
        entityType: 'appointment',
        entityId: appointmentId,
        oldValues: { status: existing.status, appointmentCode: existing.appointmentCode },
        newValues: { status: targetStatus, appointmentCode: existing.appointmentCode },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      if (visitCreated) {
        await auditService.record({
          userId: scope.userId,
          action: 'VISIT_CREATED',
          module: 'visits',
          entityType: 'visit',
          entityId: visitCreated.id,
          newValues: {
            visitCode: visitCreated.visitCode,
            appointmentId,
            appointmentCode: existing.appointmentCode,
            patientId: existing.patientId,
            doctorId: existing.doctorId,
            hasSummary: Boolean(options?.summary),
          },
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          client,
        });
      }

      return updated!;
    });
  }

  async assignDoctor(
    appointmentId: string,
    doctorId: string,
    scope: AppointmentActorScope,
    meta: RequestMeta,
  ) {
    return withTransaction(async (client) => {
      const existing = await appointmentsRepository.findById(appointmentId, client, true);
      if (!existing) {
        throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment record not found.');
      }

      if (!scope.canViewAll && existing.doctorId !== scope.userId) {
        throw new AppError(
          403,
          'OWNERSHIP_FORBIDDEN',
          'You are not authorized to reassign this appointment.',
        );
      }

      const doctorValid = await appointmentsRepository.verifyActiveDoctorUser(doctorId, client);
      if (!doctorValid) {
        throw new AppError(
          400,
          'INVALID_DOCTOR',
          'Target doctor must be an active user with the Doctor role.',
        );
      }

      if (existing.doctorId === doctorId) {
        return existing;
      }

      if (existing.status !== 'CANCELLED' && existing.status !== 'NO_SHOW') {
        await appointmentsRepository.acquireScheduleLock(
          doctorId,
          existing.appointmentDate,
          client,
        );
        const overlaps = await appointmentsRepository.hasOverlappingSlot(
          {
            doctorId,
            appointmentDate: existing.appointmentDate,
            startTime: existing.startTime,
            endTime: existing.endTime,
            excludeAppointmentId: appointmentId,
          },
          client,
        );
        if (overlaps) {
          throw new AppError(
            409,
            'SCHEDULE_CONFLICT',
            'The target doctor already has a conflicting appointment in this time slot.',
          );
        }
      }

      await appointmentsRepository.update(
        appointmentId,
        { doctorId, actorId: scope.userId },
        client,
      );

      const updated = await appointmentsRepository.findById(appointmentId, client);

      await auditService.record({
        userId: scope.userId,
        action: 'APPOINTMENT_REASSIGNED',
        module: 'calendar',
        entityType: 'appointment',
        entityId: appointmentId,
        oldValues: { doctorId: existing.doctorId, doctorName: existing.doctorName },
        newValues: { doctorId: updated?.doctorId, doctorName: updated?.doctorName },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return updated!;
    });
  }

  async getAppointmentHistory(
    appointmentId: string,
    pagination: { page: number; limit: number },
    scope: AppointmentActorScope,
  ) {
    const existing = await appointmentsRepository.findById(appointmentId);
    if (!existing) {
      throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment record not found.');
    }
    if (!scope.canViewAll && existing.doctorId !== scope.userId) {
      throw new AppError(
        403,
        'OWNERSHIP_FORBIDDEN',
        'You are not authorized to view audit history for this appointment.',
      );
    }

    return auditService.listLogs({
      entityType: 'appointment',
      entityId: appointmentId,
      page: pagination.page,
      limit: pagination.limit,
    });
  }
}

export const appointmentsService = new AppointmentsService();
