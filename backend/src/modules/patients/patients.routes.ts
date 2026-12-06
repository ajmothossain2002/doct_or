import { NextFunction, Request, Response, Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { assertDoctorRecordAccess, requirePermission } from '../../middleware/authorize';
import { AppError } from '../../shared/errors/AppError';
import { sendSuccess } from '../../shared/utils/response';
import { uuidSchema, validateSchema } from '../../shared/validators/common';
import { patientsRepository } from './patients.repository';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('patients.view'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const hasGlobalRead = req.auth!.permissions.has('users.view');
    const items = await patientsRepository.listScoped(hasGlobalRead ? null : req.auth!.userId);
    sendSuccess(res, {
      message: 'Patients fetched successfully.',
      data: items,
    });
  } catch (error) {
    next(error);
  }
});

router.get('/:id', requirePermission('patients.view'), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const patient = await patientsRepository.findById(id);
    if (!patient) {
      throw new AppError(404, 'PATIENT_NOT_FOUND', 'Patient record not found.');
    }
    assertDoctorRecordAccess(req, patient.primaryDoctorId, 'users.view');
    sendSuccess(res, {
      message: 'Patient fetched successfully.',
      data: patient,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
