import { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../shared/utils/response';
import { uuidSchema, validateSchema } from '../../shared/validators/common';
import { invoicesService } from './invoices.service';
import {
  createInvoiceSchema,
  invoiceListQuerySchema,
  recordPaymentSchema,
} from './invoices.validator';

export async function listInvoicesController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = validateSchema(invoiceListQuerySchema, req.query);
    const hasGlobalAccess = req.auth!.permissions.has('users.view');
    const result = await invoicesService.listInvoices({
      ...query,
      scopedDoctorId: hasGlobalAccess ? null : req.auth!.userId,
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
    const hasGlobalAccess = req.auth!.permissions.has('users.view');
    const detail = await invoicesService.getInvoiceDetail(id, req.auth!.userId, hasGlobalAccess);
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
    const hasGlobalAccess = req.auth!.permissions.has('users.view');
    const created = await invoicesService.createInvoice(body, req.auth!.userId, hasGlobalAccess, {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    sendSuccess(res, {
      statusCode: 201,
      message: 'Invoice created successfully.',
      data: created,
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
    const hasGlobalAccess = req.auth!.permissions.has('users.view');
    const updated = await invoicesService.recordPayment(
      id,
      body,
      req.auth!.userId,
      hasGlobalAccess,
      { ipAddress: req.clientIp, userAgent: req.userAgent },
    );
    sendSuccess(res, {
      statusCode: 201,
      message: body.entryType === 'PAYMENT' ? 'Payment recorded successfully.' : 'Refund recorded successfully.',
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
    const hasGlobalAccess = req.auth!.permissions.has('users.view');
    const updated = await invoicesService.cancelInvoice(id, req.auth!.userId, hasGlobalAccess, {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    sendSuccess(res, {
      message: 'Invoice cancelled successfully.',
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
    const hasGlobalAccess = req.auth!.permissions.has('users.view');
    const { invoiceNumber, buffer } = await invoicesService.generateInvoicePdf(
      id,
      req.auth!.userId,
      hasGlobalAccess,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${invoiceNumber}.pdf"`);
    res.setHeader('Content-Length', String(buffer.length));
    res.status(200).send(buffer);
  } catch (error) {
    next(error);
  }
}
