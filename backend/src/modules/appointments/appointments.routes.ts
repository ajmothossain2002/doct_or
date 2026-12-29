import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireAnyPermission, requirePermission } from '../../middleware/authorize';
import {
  appointmentHistoryController,
  assignAppointmentDoctorController,
  availabilityController,
  batchAvailabilityController,
  batchCreateAppointmentsController,
  cancelAppointmentController,
  completeAppointmentController,
  createAppointmentController,
  getAppointmentController,
  listAppointmentsController,
  noShowAppointmentController,
  rescheduleAppointmentController,
  updateAppointmentController,
} from './appointments.controller';

const router = Router();
router.use(authenticate);

router.get(
  '/',
  requireAnyPermission('appointments.view', 'calendar.view'),
  listAppointmentsController,
);
router.get(
  '/availability',
  requireAnyPermission('appointments.view', 'calendar.view'),
  availabilityController,
);
router.post(
  '/availability/batch',
  requireAnyPermission('appointments.view', 'calendar.view'),
  batchAvailabilityController,
);
router.post(
  '/',
  requireAnyPermission('appointments.create', 'calendar.create'),
  createAppointmentController,
);
router.post(
  '/batch',
  requireAnyPermission('appointments.create', 'calendar.create'),
  batchCreateAppointmentsController,
);
router.get(
  '/:id',
  requireAnyPermission('appointments.view', 'calendar.view'),
  getAppointmentController,
);
router.patch(
  '/:id',
  requireAnyPermission('appointments.update', 'calendar.update'),
  updateAppointmentController,
);
router.post(
  '/:id/reschedule',
  requireAnyPermission('appointments.reschedule', 'calendar.update'),
  rescheduleAppointmentController,
);
router.post(
  '/:id/cancel',
  requireAnyPermission('appointments.cancel', 'calendar.delete'),
  cancelAppointmentController,
);
router.delete(
  '/:id',
  requireAnyPermission('appointments.cancel', 'calendar.delete'),
  cancelAppointmentController,
);
router.post(
  '/:id/complete',
  requireAnyPermission('appointments.complete', 'visits.complete', 'calendar.update'),
  completeAppointmentController,
);
router.post(
  '/:id/no-show',
  requireAnyPermission('appointments.mark_no_show', 'calendar.update'),
  noShowAppointmentController,
);
router.post(
  '/:id/assign-doctor',
  requirePermission('appointments.assign_doctor'),
  assignAppointmentDoctorController,
);
router.get(
  '/:id/history',
  requireAnyPermission('appointments.view_audit', 'audit.view'),
  appointmentHistoryController,
);

export default router;
