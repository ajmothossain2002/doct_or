import { NextFunction, Request, Response } from 'express';
import { AppError } from '../../shared/errors/AppError';
import { sendSuccess } from '../../shared/utils/response';
import { uuidSchema, validateSchema } from '../../shared/validators/common';
import { completeAppointmentSchema } from '../visits/visits.validator';
import { AppointmentActorScope, appointmentsService } from './appointments.service';
import {
  appointmentHistoryQuerySchema,
  appointmentListQuerySchema,
  assignAppointmentDoctorSchema,
  availabilityQuerySchema,
  batchAvailabilitySchema,
  calendarEventsQuerySchema,
  cancelAppointmentSchema,
  createAppointmentSchema,
  createBatchAppointmentsSchema,
  rescheduleAppointmentSchema,
  updateAppointmentSchema,
} from './appointments.validator';

function buildScope(req: Request): AppointmentActorScope {
  const perms = req.auth!.permissions;
  const canViewAll = perms.has('appointments.view_all') || perms.has('users.view');
  return {
    userId: req.auth!.userId,
    canViewAll,
    canAssignDoctor: perms.has('appointments.assign_doctor') || canViewAll,
    canReschedule: perms.has('appointments.reschedule') || perms.has('calendar.update'),
    canCancel: perms.has('appointments.cancel') || perms.has('calendar.delete'),
    canComplete:
      perms.has('appointments.complete') ||
      perms.has('visits.complete') ||
      perms.has('calendar.update'),
    canMarkNoShow: perms.has('appointments.mark_no_show') || perms.has('calendar.update'),
  };
}

export async function listAppointmentsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = validateSchema(appointmentListQuerySchema, req.query);
    const scope = buildScope(req);
    const result = await appointmentsService.listAppointments(
      {
        page: query.page,
        limit: query.limit,
        from: query.from ?? query.startDate,
        to: query.to ?? query.endDate,
        status: query.status,
        patientId: query.patientId,
        doctorId: query.doctorId,
        search: query.search,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
        scopedDoctorId: scope.canViewAll ? null : scope.userId,
      },
      scope,
    );
    sendSuccess(res, {
      message: 'Appointments fetched successfully.',
      data: result.items,
      meta: result.meta,
    });
  } catch (error) {
    next(error);
  }
}

export async function calendarEventsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = validateSchema(calendarEventsQuerySchema, req.query);
    const scope = buildScope(req);
    const events = await appointmentsService.listCalendarEvents(
      {
        from: query.from,
        to: query.to,
        status: query.status,
        patientId: query.patientId,
        doctorId: query.doctorId,
        search: query.search,
        scopedDoctorId: scope.canViewAll ? null : scope.userId,
      },
      scope,
    );
    sendSuccess(res, {
      message: 'Calendar events fetched successfully.',
      data: events,
    });
  } catch (error) {
    next(error);
  }
}

export async function availabilityController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = validateSchema(availabilityQuerySchema, req.query);
    const result = await appointmentsService.checkAvailability(query, buildScope(req));
    sendSuccess(res, {
      message: result.message,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function batchAvailabilityController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = validateSchema(batchAvailabilitySchema, req.body);
    const result = await appointmentsService.checkBatchAvailability(body, buildScope(req));
    sendSuccess(res, {
      message: result.allAvailable
        ? 'All selected dates are available.'
        : 'Some selected dates have scheduling conflicts.',
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function getAppointmentController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const appt = await appointmentsService.getAppointmentById(id, buildScope(req));
    sendSuccess(res, {
      message: 'Appointment fetched successfully.',
      data: appt,
    });
  } catch (error) {
    next(error);
  }
}

export async function createAppointmentController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = validateSchema(createAppointmentSchema, req.body);
    const created = await appointmentsService.createAppointment(body, buildScope(req), {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    sendSuccess(res, {
      statusCode: 201,
      message: 'Appointment scheduled successfully.',
      data: created,
    });
  } catch (error) {
    next(error);
  }
}

export async function batchCreateAppointmentsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = validateSchema(createBatchAppointmentsSchema, req.body);
    const result = await appointmentsService.createBatchAppointments(body, buildScope(req), {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    sendSuccess(res, {
      statusCode: 201,
      message:
        result.skippedDates.length > 0
          ? `Scheduled ${result.created.length} appointment(s); skipped ${result.skippedDates.length} conflicting date(s).`
          : `Scheduled ${result.created.length} appointment(s) successfully.`,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateAppointmentController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const body = validateSchema(updateAppointmentSchema, req.body);
    const updated = await appointmentsService.updateAppointment(id, body, buildScope(req), {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    sendSuccess(res, {
      message: 'Appointment updated successfully.',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

export async function rescheduleAppointmentController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const body = validateSchema(rescheduleAppointmentSchema, req.body);
    const updated = await appointmentsService.rescheduleAppointment(id, body, buildScope(req), {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    sendSuccess(res, {
      message: 'Appointment rescheduled successfully.',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

export async function cancelAppointmentController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const body = validateSchema(cancelAppointmentSchema, req.body ?? {});
    const updated = await appointmentsService.cancelAppointment(
      id,
      body.cancellationReason,
      buildScope(req),
      { ipAddress: req.clientIp, userAgent: req.userAgent },
    );
    sendSuccess(res, {
      message: 'Appointment cancelled successfully.',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

export async function completeAppointmentController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const body = validateSchema(completeAppointmentSchema, req.body ?? {});
    if (body.summary && !req.auth!.permissions.has('visits.update_summary')) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Missing permission to record a visit summary during completion.',
      );
    }
    const updated = await appointmentsService.transitionStatus(
      id,
      'COMPLETED',
      buildScope(req),
      { ipAddress: req.clientIp, userAgent: req.userAgent },
      { summary: body.summary ?? null },
    );
    sendSuccess(res, {
      message: 'Appointment marked as completed.',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

export async function noShowAppointmentController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const updated = await appointmentsService.transitionStatus(id, 'NO_SHOW', buildScope(req), {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    sendSuccess(res, {
      message: 'Appointment marked as no-show.',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

export async function assignAppointmentDoctorController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const body = validateSchema(assignAppointmentDoctorSchema, req.body);
    const updated = await appointmentsService.assignDoctor(id, body.doctorId, buildScope(req), {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    sendSuccess(res, {
      message: 'Appointment doctor reassigned successfully.',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

export async function appointmentHistoryController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const query = validateSchema(appointmentHistoryQuerySchema, req.query);
    const result = await appointmentsService.getAppointmentHistory(id, query, buildScope(req));
    sendSuccess(res, {
      message: 'Appointment history fetched successfully.',
      data: result.items,
      meta: result.meta,
    });
  } catch (error) {
    next(error);
  }
}
