import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate';
import { requireAnyPermission, requirePermission } from '../../middleware/authorize';
import {
  cancelInvoiceController,
  createInvoiceController,
  downloadInvoicePdfController,
  getInvoiceController,
  issueInvoiceController,
  listInvoicePaymentsController,
  listInvoicesController,
  recordPaymentController,
  updateDraftInvoiceController,
  voidInvoiceController,
} from './invoices.controller';

const router = Router();
router.use(authenticate);

router.get('/', requirePermission('invoices.view'), listInvoicesController);
router.post('/', requirePermission('invoices.create'), createInvoiceController);
router.get('/:id', requirePermission('invoices.view'), getInvoiceController);
router.patch('/:id', requirePermission('invoices.create'), updateDraftInvoiceController);
router.post('/:id/issue', requirePermission('invoices.issue'), issueInvoiceController);
router.post('/:id/void', requirePermission('invoices.void'), voidInvoiceController);
router.post(
  '/:id/cancel',
  requireAnyPermission('invoices.void', 'invoices.create'),
  cancelInvoiceController,
);
router.get('/:id/payments', requirePermission('payments.view'), listInvoicePaymentsController);
router.post('/:id/payments', requirePermission('payments.create'), recordPaymentController);
router.get('/:id/pdf', requirePermission('invoices.download'), downloadInvoicePdfController);

export default router;
