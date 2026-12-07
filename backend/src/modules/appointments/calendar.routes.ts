import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireAnyPermission } from '../../middleware/authorize';
import { calendarEventsController } from './appointments.controller';

const router = Router();
router.use(authenticate);

router.get(
  '/events',
  requireAnyPermission('calendar.view', 'appointments.view'),
  calendarEventsController,
);

export default router;
