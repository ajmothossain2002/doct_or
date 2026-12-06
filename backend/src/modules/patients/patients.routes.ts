import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireAnyPermission, requirePermission } from '../../middleware/authorize';
import {
  archivePatientController,
  assignDoctorController,
  createPatientController,
  getPatientController,
  listPatientAuditLogsController,
  listPatientsController,
  restorePatientController,
  updatePatientController,
} from './patients.controller';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('patients.view'), listPatientsController);
router.post('/', requirePermission('patients.create'), createPatientController);
router.get('/:id', requirePermission('patients.view'), getPatientController);
router.patch('/:id', requirePermission('patients.update'), updatePatientController);
router.post(
  '/:id/archive',
  requireAnyPermission('patients.archive', 'patients.delete'),
  archivePatientController,
);
router.delete(
  '/:id',
  requireAnyPermission('patients.archive', 'patients.delete'),
  archivePatientController,
);
router.post('/:id/restore', requirePermission('patients.restore'), restorePatientController);
router.post('/:id/assign-doctor', requirePermission('patients.assign'), assignDoctorController);
router.get(
  '/:id/audit-logs',
  requirePermission('patients.view', 'patients.view_audit'),
  listPatientAuditLogsController,
);

export default router;
