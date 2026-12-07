import { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../shared/utils/response';
import { uuidSchema, validateSchema } from '../../shared/validators/common';
import { invoicesService } from './invoices.service';
import {
  createInvoiceSchema,
  invoiceListQuerySchema,
  recordPaymentSchema,
  updateDraftInvoiceSchema,
  voidInvoiceSchema,
} from './invoices.validator';

function hasGlobalInvoiceAccess(req: Request): boolean {
  return (
    req.auth!.permissions.has('invoices.view_all') || req.auth!.permissions.has('users.view')
  );
}

function hasGlobalPaymentAccess(req: Request): boolean {
  return req.auth!.permissions.has('payments.view_all') || hasGlobalInvoiceAccess(req);
}

export async function listInvoicesController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = validateSchema(invoiceListQuerySchema, req.query);
    const globalAccess = hasGlobalInvoiceAccess(req);
    const result = await invoicesService.listInvoices({
      ...query,
      scopedDoctorId: globalAccess ? null : req.auth!.userId,
    });
    sendSuccess(res, {
      message: 'Invoices fetched successfully.',
      data: result.items,
      meta: result.meta,
    });
  } catch (error) {
    next(error);
  }
}

export async function getInvoiceController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const detail = await invoicesService.getInvoiceDetail(
      id,
      req.auth!.userId,
      hasGlobalInvoiceAccess(req),
    );
    sendSuccess(res, {
      message: 'Invoice fetched successfully.',
      data: detail,
    });
  } catch (error) {
    next(error);
  }
}

export async function createInvoiceController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = validateSchema(createInvoiceSchema, req.body);
    const created = await invoicesService.createInvoice(
      body,
      req.auth!.userId,
      hasGlobalInvoiceAccess(req),
      req.auth!.permissions.has('invoices.issue'),
      {
        ipAddress: req.clientIp,
        userAgent: req.userAgent,
      },
    );
    sendSuccess(res, {
      statusCode: 201,
      message: created.status === 'DRAFT' ? 'Draft invoice created successfully.' : 'Invoice created and issued successfully.',
      data: created,
    });
  } catch (error) {
    next(error);
  }
}

export async function createVisitInvoiceController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const visitId = validateSchema(uuidSchema, req.params.id);
    const body = validateSchema(createInvoiceSchema, req.body);
    const created = await invoicesService.createInvoice(
      { ...body, visitId },
      req.auth!.userId,
      hasGlobalInvoiceAccess(req),
      req.auth!.permissions.has('invoices.issue'),
      {
        ipAddress: req.clientIp,
        userAgent: req.userAgent,
      },
    );
    sendSuccess(res, {
      statusCode: 201,
      message: created.status === 'DRAFT' ? 'Draft invoice created successfully.' : 'Invoice created and issued successfully.',
      data: created,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateDraftInvoiceController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const body = validateSchema(updateDraftInvoiceSchema, req.body);
    const updated = await invoicesService.updateDraftInvoice(
      id,
      body,
      req.auth!.userId,
      hasGlobalInvoiceAccess(req),
      { ipAddress: req.clientIp, userAgent: req.userAgent },
    );
    sendSuccess(res, {
      message: 'Draft invoice updated successfully.',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

export async function issueInvoiceController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const updated = await invoicesService.issueInvoice(
      id,
      req.auth!.userId,
      hasGlobalInvoiceAccess(req),
      { ipAddress: req.clientIp, userAgent: req.userAgent },
    );
    sendSuccess(res, {
      message: 'Invoice issued successfully.',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

export async function listInvoicePaymentsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const payments = await invoicesService.getInvoicePayments(
      id,
      req.auth!.userId,
      hasGlobalPaymentAccess(req),
    );
    sendSuccess(res, {
      message: 'Invoice payments fetched successfully.',
      data: payments,
    });
  } catch (error) {
    next(error);
  }
}

export async function recordPaymentController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const body = validateSchema(recordPaymentSchema, req.body);
    const updated = await invoicesService.recordPayment(
      id,
      body,
      req.auth!.userId,
      hasGlobalInvoiceAccess(req),
      { ipAddress: req.clientIp, userAgent: req.userAgent },
    );
    sendSuccess(res, {
      statusCode: 201,
      message:
        body.entryType === 'PAYMENT'
          ? 'Payment recorded successfully.'
          : 'Refund recorded successfully.',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

export async function voidInvoiceController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const body = validateSchema(voidInvoiceSchema, req.body);
    const updated = await invoicesService.voidInvoice(
      id,
      body.voidReason,
      req.auth!.userId,
      hasGlobalInvoiceAccess(req),
      { ipAddress: req.clientIp, userAgent: req.userAgent },
    );
    sendSuccess(res, {
      message: 'Invoice voided successfully.',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

export async function cancelInvoiceController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const rawReason = typeof req.body?.voidReason === 'string' && req.body.voidReason.trim().length >= 3
      ? req.body.voidReason.trim()
      : 'Invoice cancelled by authorized user';
    const updated = await invoicesService.voidInvoice(
      id,
      rawReason,
      req.auth!.userId,
      hasGlobalInvoiceAccess(req),
      { ipAddress: req.clientIp, userAgent: req.userAgent },
    );
    sendSuccess(res, {
      message: 'Invoice voided successfully.',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

export async function downloadInvoicePdfController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const { invoiceNumber, buffer } = await invoicesService.generateInvoicePdf(
      id,
      req.auth!.userId,
      hasGlobalInvoiceAccess(req),
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="invoice-${invoiceNumber}.pdf"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.status(200).send(buffer);
  } catch (error) {
    next(error);
  }
}
