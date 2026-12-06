import { NextFunction, Request, Response, Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { assertDoctorRecordAccess, requirePermission } from '../../middleware/authorize';
import { AppError } from '../../shared/errors/AppError';
import { sendSuccess } from '../../shared/utils/response';
import { uuidSchema, validateSchema } from '../../shared/validators/common';
import { appointmentsRepository } from './appointments.repository';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('calendar.view'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const hasGlobalRead = req.auth!.permissions.has('users.view');
    const items = await appointmentsRepository.listScoped(hasGlobalRead ? null : req.auth!.userId);
    sendSuccess(res, {
      message: 'Appointments fetched successfully.',
      data: items,
    });
  } catch (error) {
    next(error);
  }
});

router.get('/:id', requirePermission('calendar.view'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const appointment = await appointmentsRepository.findById(id);
    if (!appointment) {
      throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Appointment record not found.');
    }
    assertDoctorRecordAccess(req, appointment.doctorId, 'users.view');
    sendSuccess(res, {
      message: 'Appointment fetched successfully.',
      data: appointment,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
