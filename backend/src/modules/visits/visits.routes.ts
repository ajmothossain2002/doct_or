import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requirePermission } from '../../middleware/authorize';
import { createVisitInvoiceController } from '../invoices/invoices.controller';
import {
  getVisitController,
  listVisitsController,
  updateVisitSummaryController,
} from './visits.controller';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('visits.view'), listVisitsController);
router.get('/:id', requirePermission('visits.view'), getVisitController);
router.patch('/:id', requirePermission('visits.update_summary'), updateVisitSummaryController);
router.post('/:id/invoices', requirePermission('invoices.create'), createVisitInvoiceController);

export default router;
