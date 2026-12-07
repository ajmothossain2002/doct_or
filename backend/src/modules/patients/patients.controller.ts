import { NextFunction, Request, Response } from 'express';
import { AppError } from '../../shared/errors/AppError';
import { sendSuccess } from '../../shared/utils/response';
import { uuidSchema, validateSchema } from '../../shared/validators/common';
import { patientsService, PatientActorScope } from './patients.service';
import {
  assignDoctorSchema,
  createPatientSchema,
  patientAuditQuerySchema,
  patientListQuerySchema,
  updatePatientSchema,
} from './patients.validator';

function buildScope(req: Request): PatientActorScope {
  const perms = req.auth!.permissions;
  const canViewAll = perms.has('patients.view_all');
  return {
    userId: req.auth!.userId,
    canViewAll,
    canViewArchived: canViewAll || perms.has('patients.restore'),
    canAssignDoctor: perms.has('patients.assign'),
  };
}

export async function listPatientsController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = validateSchema(patientListQuerySchema, req.query);
    const scope = buildScope(req);
    const result = await patientsService.listPatients(
      {
        page: query.page,
        limit: query.limit,
        search: query.search,
        gender: query.gender,
        status: query.status,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
        doctorId: query.doctorId ?? query.primaryDoctorId,
        createdFrom: query.createdFrom,
        createdTo: query.createdTo,
        scopedDoctorId: scope.canViewAll ? null : scope.userId,
      },
      scope,
    );
    sendSuccess(res, {
      message: 'Patients fetched successfully.',
      data: result.items,
      meta: result.meta,
    });
  } catch (error) {
    next(error);
  }
}

export async function getPatientController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const patient = await patientsService.getPatientDetail(id, buildScope(req));
    sendSuccess(res, {
      message: 'Patient fetched successfully.',
      data: patient,
    });
  } catch (error) {
    next(error);
  }
}

export async function createPatientController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = validateSchema(createPatientSchema, req.body);
    const created = await patientsService.createPatient(body, buildScope(req), {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    sendSuccess(res, {
      statusCode: 201,
      message: 'Patient registered successfully.',
      data: created,
    });
  } catch (error) {
    next(error);
  }
}

export async function updatePatientController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    if (req.body && typeof req.body === 'object' && 'primaryDoctorId' in req.body) {
      throw new AppError(
        400,
        'REASSIGN_ENDPOINT_REQUIRED',
        'Use the dedicated assign-doctor operation to change a patient’s primary doctor.',
      );
    }
    const body = validateSchema(updatePatientSchema, req.body);
    const updated = await patientsService.updatePatient(id, body, buildScope(req), {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    sendSuccess(res, {
      message: 'Patient updated successfully.',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

export async function archivePatientController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const archived = await patientsService.archivePatient(id, buildScope(req), {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    sendSuccess(res, {
      message: 'Patient archived successfully.',
      data: archived,
    });
  } catch (error) {
    next(error);
  }
}

export async function restorePatientController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const restored = await patientsService.restorePatient(id, buildScope(req), {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    sendSuccess(res, {
      message: 'Patient restored successfully.',
      data: restored,
    });
  } catch (error) {
    next(error);
  }
}

export async function assignDoctorController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const body = validateSchema(assignDoctorSchema, req.body);
    const updated = await patientsService.assignDoctor(id, body.doctorId, buildScope(req), {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    sendSuccess(res, {
      message: 'Primary doctor assigned successfully.',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

export async function listPatientAuditLogsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const query = validateSchema(patientAuditQuerySchema, req.query);
    const result = await patientsService.getPatientAuditLogs(id, query, buildScope(req));
    sendSuccess(res, {
      message: 'Patient audit logs fetched successfully.',
      data: result.items,
      meta: result.meta,
    });
  } catch (error) {
    next(error);
  }
}
