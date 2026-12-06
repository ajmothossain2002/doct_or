import { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../shared/utils/response';
import { validateSchema } from '../../shared/validators/common';
import { auditService } from './audit.service';
import { auditListQuerySchema } from './audit.validator';

export async function listAuditLogsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = validateSchema(auditListQuerySchema, req.query);
    const result = await auditService.listLogs(query);
    sendSuccess(res, {
      message: 'Audit logs fetched successfully.',
      data: result.items,
      meta: result.meta,
    });
  } catch (error) {
    next(error);
  }
}
