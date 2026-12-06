import { withTransaction } from '../../config/database';
import { AppError } from '../../shared/errors/AppError';
import { auditService } from '../audit/audit.service';
import { RequestMeta } from '../auth/auth.types';
import { patientsRepository } from './patients.repository';
import { PatientListFilter, PatientRecord } from './patients.types';

const DIFF_TRACKED_FIELDS: Array<keyof PatientRecord> = [
  'fullName',
  'phone',
  'email',
  'gender',
  'dateOfBirth',
  'addressLine',
  'city',
  'state',
  'postalCode',
  'country',
  'emergencyContactName',
  'emergencyContactPhone',
  'notes',
];

function computeChangedFields(before: PatientRecord, after: PatientRecord) {
  const oldValues: Record<string, unknown> = {};
  const newValues: Record<string, unknown> = {};
  for (const field of DIFF_TRACKED_FIELDS) {
    if (before[field] !== after[field]) {
      oldValues[field] = before[field];
      newValues[field] = after[field];
    }
  }
  return { oldValues, newValues };
}

export interface PatientActorScope {
  userId: string;
  canViewAll: boolean;
  canViewArchived: boolean;
  canAssignDoctor: boolean;
}

export class PatientsService {
  async listPatients(filter: PatientListFilter, scope: PatientActorScope) {
    if (!scope.canViewAll && filter.doctorId && filter.doctorId !== scope.userId) {
      throw new AppError(403, 'FORBIDDEN', 'You are not authorized to filter across other doctors.');
    }

    if ((filter.status === 'archived' || filter.status === 'all') && !scope.canViewArchived) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to view archived patient records.');
    }

    const { items, total } = await patientsRepository.list({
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

  async getPatientDetail(patientId: string, scope: PatientActorScope) {
    const detail = await patientsRepository.findDetailById(patientId, scope.canViewArchived);
    if (!detail) {
      throw new AppError(404, 'PATIENT_NOT_FOUND', 'Patient record not found.');
    }
    if (!scope.canViewAll && detail.primaryDoctorId !== scope.userId) {
      throw new AppError(403, 'OWNERSHIP_FORBIDDEN', 'You are not authorized to access this patient record.');
    }
    return detail;
  }

  async createPatient(
    input: {
      fullName: string;
      phone?: string | null;
      email?: string | null;
      gender?: string | null;
      dateOfBirth?: string | null;
      addressLine?: string | null;
      address?: string | null;
      city?: string | null;
      state?: string | null;
      postalCode?: string | null;
      country?: string | null;
      emergencyContactName?: string | null;
      emergencyContactPhone?: string | null;
      notes?: string | null;
      primaryDoctorId?: string;
    },
    scope: PatientActorScope,
    meta: RequestMeta,
  ) {
    const canSelectDoctor = scope.canViewAll || scope.canAssignDoctor;
    if (!canSelectDoctor && input.primaryDoctorId && input.primaryDoctorId !== scope.userId) {
      throw new AppError(
        403,
        'OWNERSHIP_FORBIDDEN',
        'Doctors can only register patients under their own account.',
      );
    }

    const assignedDoctorId = canSelectDoctor ? input.primaryDoctorId ?? scope.userId : scope.userId;

    return withTransaction(async (client) => {
      const doctor = await patientsRepository.verifyActiveDoctorUser(assignedDoctorId, client);
      if (!doctor) {
        throw new AppError(
          400,
          'INVALID_DOCTOR',
          'Assigned primary doctor must be an active user with the Doctor role.',
        );
      }

      const patientCode = await patientsRepository.generateNextPatientCode(client);
      const effectiveAddressLine = input.addressLine ?? input.address ?? null;

      const patientId = await patientsRepository.create(
        {
          patientCode,
          fullName: input.fullName.trim(),
          phone: input.phone ?? null,
          email: input.email ?? null,
          gender: input.gender ?? null,
          dateOfBirth: input.dateOfBirth ?? null,
          addressLine: effectiveAddressLine,
          city: input.city ?? null,
          state: input.state ?? null,
          postalCode: input.postalCode ?? null,
          country: input.country ?? 'India',
          emergencyContactName: input.emergencyContactName ?? null,
          emergencyContactPhone: input.emergencyContactPhone ?? null,
          notes: input.notes ?? null,
          primaryDoctorId: assignedDoctorId,
          actorId: scope.userId,
        },
        client,
      );

      const created = await patientsRepository.findById(patientId, { client });

      await auditService.record({
        userId: scope.userId,
        action: 'PATIENT_CREATED',
        module: 'patients',
        entityType: 'patient',
        entityId: patientId,
        newValues: {
          patientCode: created?.patientCode,
          fullName: created?.fullName,
          primaryDoctorId: created?.primaryDoctorId,
          primaryDoctorName: created?.primaryDoctorName,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return created!;
    });
  }

  async updatePatient(
    patientId: string,
    input: {
      fullName?: string;
      phone?: string | null;
      email?: string | null;
      gender?: string | null;
      dateOfBirth?: string | null;
      addressLine?: string | null;
      address?: string | null;
      city?: string | null;
      state?: string | null;
      postalCode?: string | null;
      country?: string | null;
      emergencyContactName?: string | null;
      emergencyContactPhone?: string | null;
      notes?: string | null;
    },
    scope: PatientActorScope,
    meta: RequestMeta,
  ) {
    return withTransaction(async (client) => {
      const existing = await patientsRepository.findById(patientId, {
        includeArchived: false,
        client,
        forUpdate: true,
      });
      if (!existing) {
        throw new AppError(404, 'PATIENT_NOT_FOUND', 'Active patient record not found.');
      }

      if (!scope.canViewAll && existing.primaryDoctorId !== scope.userId) {
        throw new AppError(
          403,
          'OWNERSHIP_FORBIDDEN',
          'You are not authorized to update this patient record.',
        );
      }

      const effectiveAddressLine =
        input.addressLine !== undefined ? input.addressLine : input.address;

      await patientsRepository.update(
        patientId,
        {
          fullName: input.fullName ? input.fullName.trim() : undefined,
          phone: input.phone,
          email: input.email,
          gender: input.gender,
          dateOfBirth: input.dateOfBirth,
          addressLine: effectiveAddressLine,
          city: input.city,
          state: input.state,
          postalCode: input.postalCode,
          country: input.country,
          emergencyContactName: input.emergencyContactName,
          emergencyContactPhone: input.emergencyContactPhone,
          notes: input.notes,
          actorId: scope.userId,
        },
        client,
      );

      const updated = await patientsRepository.findById(patientId, { client });
      const { oldValues, newValues } = computeChangedFields(existing, updated!);

      if (Object.keys(newValues).length > 0) {
        await auditService.record({
          userId: scope.userId,
          action: 'PATIENT_UPDATED',
          module: 'patients',
          entityType: 'patient',
          entityId: patientId,
          oldValues,
          newValues,
          ipAddress: meta.ipAddress,
          userAgent: meta.userAgent,
          client,
        });
      }

      return updated!;
    });
  }

  async archivePatient(patientId: string, scope: PatientActorScope, meta: RequestMeta) {
    return withTransaction(async (client) => {
      const existing = await patientsRepository.findById(patientId, {
        includeArchived: true,
        client,
        forUpdate: true,
      });
      if (!existing) {
        throw new AppError(404, 'PATIENT_NOT_FOUND', 'Patient record not found.');
      }

      if (!scope.canViewAll && existing.primaryDoctorId !== scope.userId) {
        throw new AppError(
          403,
          'OWNERSHIP_FORBIDDEN',
          'You are not authorized to archive this patient record.',
        );
      }

      if (existing.isArchived) {
        throw new AppError(409, 'ALREADY_ARCHIVED', 'Patient record is already archived.');
      }

      await patientsRepository.archive(patientId, scope.userId, client);
      const updated = await patientsRepository.findById(patientId, {
        includeArchived: true,
        client,
      });

      await auditService.record({
        userId: scope.userId,
        action: 'PATIENT_ARCHIVED',
        module: 'patients',
        entityType: 'patient',
        entityId: patientId,
        oldValues: { isArchived: false, patientCode: existing.patientCode },
        newValues: { isArchived: true, deletedAt: updated?.deletedAt },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return updated!;
    });
  }

  async restorePatient(patientId: string, scope: PatientActorScope, meta: RequestMeta) {
    return withTransaction(async (client) => {
      const existing = await patientsRepository.findById(patientId, {
        includeArchived: true,
        client,
        forUpdate: true,
      });
      if (!existing) {
        throw new AppError(404, 'PATIENT_NOT_FOUND', 'Patient record not found.');
      }

      if (!scope.canViewAll && existing.primaryDoctorId !== scope.userId) {
        throw new AppError(
          403,
          'OWNERSHIP_FORBIDDEN',
          'You are not authorized to restore this patient record.',
        );
      }

      if (!existing.isArchived) {
        throw new AppError(409, 'NOT_ARCHIVED', 'Patient record is already active.');
      }

      await patientsRepository.restore(patientId, scope.userId, client);
      const updated = await patientsRepository.findById(patientId, {
        includeArchived: true,
        client,
      });

      await auditService.record({
        userId: scope.userId,
        action: 'PATIENT_RESTORED',
        module: 'patients',
        entityType: 'patient',
        entityId: patientId,
        oldValues: { isArchived: true, deletedAt: existing.deletedAt },
        newValues: { isArchived: false, patientCode: existing.patientCode },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return updated!;
    });
  }

  async assignDoctor(
    patientId: string,
    doctorId: string,
    scope: PatientActorScope,
    meta: RequestMeta,
  ) {
    return withTransaction(async (client) => {
      const existing = await patientsRepository.findById(patientId, {
        includeArchived: true,
        client,
        forUpdate: true,
      });
      if (!existing) {
        throw new AppError(404, 'PATIENT_NOT_FOUND', 'Patient record not found.');
      }

      if (!scope.canViewAll && existing.primaryDoctorId !== scope.userId) {
        throw new AppError(
          403,
          'OWNERSHIP_FORBIDDEN',
          'You are not authorized to reassign this patient record.',
        );
      }

      const targetDoctor = await patientsRepository.verifyActiveDoctorUser(doctorId, client);
      if (!targetDoctor) {
        throw new AppError(
          400,
          'INVALID_DOCTOR',
          'Target primary doctor must be an active user with the Doctor role.',
        );
      }

      if (existing.primaryDoctorId === doctorId) {
        return existing;
      }

      await patientsRepository.reassignDoctor(patientId, doctorId, scope.userId, client);
      const updated = await patientsRepository.findById(patientId, {
        includeArchived: true,
        client,
      });

      await auditService.record({
        userId: scope.userId,
        action: 'PATIENT_REASSIGNED',
        module: 'patients',
        entityType: 'patient',
        entityId: patientId,
        oldValues: {
          primaryDoctorId: existing.primaryDoctorId,
          primaryDoctorName: existing.primaryDoctorName,
        },
        newValues: {
          primaryDoctorId: updated?.primaryDoctorId,
          primaryDoctorName: updated?.primaryDoctorName,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return updated!;
    });
  }

  async getPatientAuditLogs(
    patientId: string,
    pagination: { page: number; limit: number },
    scope: PatientActorScope,
  ) {
    const existing = await patientsRepository.findById(patientId, {
      includeArchived: scope.canViewArchived,
    });
    if (!existing) {
      throw new AppError(404, 'PATIENT_NOT_FOUND', 'Patient record not found.');
    }
    if (!scope.canViewAll && existing.primaryDoctorId !== scope.userId) {
      throw new AppError(403, 'OWNERSHIP_FORBIDDEN', 'You are not authorized to view audit logs for this patient.');
    }

    return auditService.listLogs({
      entityType: 'patient',
      entityId: patientId,
      page: pagination.page,
      limit: pagination.limit,
    });
  }
}

export const patientsService = new PatientsService();
