import { withTransaction } from '../../config/database';
import { AppError } from '../../shared/errors/AppError';
import { auditService } from '../audit/audit.service';
import { RequestMeta } from '../auth/auth.types';
import { appointmentsRepository } from './appointments.repository';
import { AppointmentListFilter, AppointmentStatus } from './appointments.types';

export class AppointmentsService {
  async listAppointments(filter: AppointmentListFilter) {
    return appointmentsRepository.list(filter);
  }

  async getAppointmentById(appointmentId: string, actorId: string, hasGlobalAccess: boolean) {
    const appt = await appointmentsRepository.findById(appointmentId);
    if (!appt) {
      throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment record not found.');
    }
    if (!hasGlobalAccess && appt.doctorId !== actorId) {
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
      endTime: string;
      status: 'SCHEDULED' | 'CONFIRMED';
      reason?: string | null;
      notes?: string | null;
    },
    actorId: string,
    hasGlobalAccess: boolean,
    meta: RequestMeta,
  ) {
    if (!hasGlobalAccess && input.doctorId && input.doctorId !== actorId) {
      throw new AppError(
        403,
        'OWNERSHIP_FORBIDDEN',
        'Doctors can only schedule appointments on their own calendar.',
      );
    }

    return withTransaction(async (client) => {
      const patient = await appointmentsRepository.findPatientOwnership(input.patientId, client);
      if (!patient) {
        throw new AppError(404, 'PATIENT_NOT_FOUND', 'Patient record not found.');
      }

      if (!hasGlobalAccess && patient.primaryDoctorId !== actorId) {
        throw new AppError(
          403,
          'OWNERSHIP_FORBIDDEN',
          'You cannot schedule appointments for another doctor’s patient.',
        );
      }

      const doctorId = hasGlobalAccess ? input.doctorId ?? patient.primaryDoctorId : actorId;

      const overlaps = await appointmentsRepository.hasOverlappingSlot(
        {
          doctorId,
          appointmentDate: input.appointmentDate,
          startTime: input.startTime,
          endTime: input.endTime,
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

      const appointmentId = await appointmentsRepository.create(
        {
          patientId: input.patientId,
          doctorId,
          appointmentDate: input.appointmentDate,
          startTime: input.startTime,
          endTime: input.endTime,
          status: input.status,
          reason: input.reason ?? null,
          notes: input.notes ?? null,
          actorId,
        },
        client,
      );

      const created = await appointmentsRepository.findById(appointmentId, client);

      await auditService.record({
        userId: actorId,
        action: 'APPOINTMENT_CREATED',
        module: 'calendar',
        entityType: 'appointment',
        entityId: appointmentId,
        newValues: created,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return created!;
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
    actorId: string,
    hasGlobalAccess: boolean,
    meta: RequestMeta,
  ) {
    return withTransaction(async (client) => {
      const existing = await appointmentsRepository.findById(appointmentId, client);
      if (!existing) {
        throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment record not found.');
      }

      if (!hasGlobalAccess && existing.doctorId !== actorId) {
        throw new AppError(
          403,
          'OWNERSHIP_FORBIDDEN',
          'You are not authorized to modify this appointment.',
        );
      }

      const nextDate = input.appointmentDate ?? existing.appointmentDate;
      const nextStart = input.startTime ?? existing.startTime;
      const nextEnd = input.endTime ?? existing.endTime;
      const nextStatus = input.status ?? existing.status;

      if (nextEnd <= nextStart) {
        throw new AppError(400, 'VALIDATION_ERROR', 'End time must be later than start time.');
      }

      if (nextStatus !== 'CANCELLED' && nextStatus !== 'NO_SHOW') {
        const overlaps = await appointmentsRepository.hasOverlappingSlot(
          {
            doctorId: existing.doctorId,
            appointmentDate: nextDate,
            startTime: nextStart,
            endTime: nextEnd,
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
        { ...input, actorId },
        client,
      );

      const updated = await appointmentsRepository.findById(appointmentId, client);

      await auditService.record({
        userId: actorId,
        action: nextStatus === 'CANCELLED' && existing.status !== 'CANCELLED'
          ? 'APPOINTMENT_CANCELLED'
          : 'APPOINTMENT_UPDATED',
        module: 'calendar',
        entityType: 'appointment',
        entityId: appointmentId,
        oldValues: existing,
        newValues: updated,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return updated!;
    });
  }

  async cancelAppointment(
    appointmentId: string,
    actorId: string,
    hasGlobalAccess: boolean,
    meta: RequestMeta,
  ) {
    return this.updateAppointment(
      appointmentId,
      { status: 'CANCELLED' },
      actorId,
      hasGlobalAccess,
      meta,
    );
  }
}

export const appointmentsService = new AppointmentsService();
