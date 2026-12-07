import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requirePermission } from '../../middleware/authorize';
import {
  createServiceController,
  deleteServiceController,
  getServiceController,
  listServicesController,
  restoreServiceController,
  updateServiceController,
} from './services.controller';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('services.view'), listServicesController);
router.post('/', requirePermission('services.create'), createServiceController);
router.get('/:id', requirePermission('services.view'), getServiceController);
router.patch('/:id', requirePermission('services.update'), updateServiceController);
router.delete('/:id', requirePermission('services.delete'), deleteServiceController);
router.post('/:id/restore', requirePermission('services.restore'), restoreServiceController);

export default router;
