import { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../shared/utils/response';
import { uuidSchema, validateSchema } from '../../shared/validators/common';
import { appointmentsService } from './appointments.service';
import {
  appointmentListQuerySchema,
  createAppointmentSchema,
  updateAppointmentSchema,
} from './appointments.validator';

export async function listAppointmentsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = validateSchema(appointmentListQuerySchema, req.query);
    const hasGlobalAccess = req.auth!.permissions.has('users.view');
    const items = await appointmentsService.listAppointments({
      ...query,
      scopedDoctorId: hasGlobalAccess ? null : req.auth!.userId,
    });
    sendSuccess(res, {
      message: 'Appointments fetched successfully.',
      data: items,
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
    const hasGlobalAccess = req.auth!.permissions.has('users.view');
    const appt = await appointmentsService.getAppointmentById(
      id,
      req.auth!.userId,
      hasGlobalAccess,
    );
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
    const hasGlobalAccess = req.auth!.permissions.has('users.view');
    const created = await appointmentsService.createAppointment(
      body,
      req.auth!.userId,
      hasGlobalAccess,
      { ipAddress: req.clientIp, userAgent: req.userAgent },
    );
    sendSuccess(res, {
      statusCode: 201,
      message: 'Appointment scheduled successfully.',
      data: created,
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
    const hasGlobalAccess = req.auth!.permissions.has('users.view');
    const updated = await appointmentsService.updateAppointment(
      id,
      body,
      req.auth!.userId,
      hasGlobalAccess,
      { ipAddress: req.clientIp, userAgent: req.userAgent },
    );
    sendSuccess(res, {
      message: 'Appointment updated successfully.',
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
    const hasGlobalAccess = req.auth!.permissions.has('users.view');
    const updated = await appointmentsService.cancelAppointment(
      id,
      req.auth!.userId,
      hasGlobalAccess,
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
