import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requirePermission } from '../../middleware/authorize';
import {
  cancelAppointmentController,
  createAppointmentController,
  getAppointmentController,
  listAppointmentsController,
  updateAppointmentController,
} from './appointments.controller';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('calendar.view'), listAppointmentsController);
router.post('/', requirePermission('calendar.create'), createAppointmentController);
router.get('/:id', requirePermission('calendar.view'), getAppointmentController);
router.patch('/:id', requirePermission('calendar.update'), updateAppointmentController);
router.delete('/:id', requirePermission('calendar.delete'), cancelAppointmentController);

export default router;
