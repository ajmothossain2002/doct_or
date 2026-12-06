import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requirePermission } from '../../middleware/authorize';
import {
  cancelInvoiceController,
  createInvoiceController,
  downloadInvoicePdfController,
  getInvoiceController,
  listInvoicesController,
  recordPaymentController,
} from './invoices.controller';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('invoices.view'), listInvoicesController);
router.post('/', requirePermission('invoices.create'), createInvoiceController);
router.get('/:id', requirePermission('invoices.view'), getInvoiceController);
router.post('/:id/payments', requirePermission('invoices.create'), recordPaymentController);
router.post('/:id/cancel', requirePermission('invoices.create'), cancelInvoiceController);
router.get('/:id/pdf', requirePermission('invoices.download'), downloadInvoicePdfController);

export default router;
