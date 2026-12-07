import { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../shared/utils/response';
import { uuidSchema, validateSchema } from '../../shared/validators/common';
import { VisitActorScope, visitsService } from './visits.service';
import { updateVisitSummarySchema, visitListQuerySchema } from './visits.validator';

function buildVisitScope(req: Request): VisitActorScope {
  const perms = req.auth!.permissions;
  const canViewAll =
    perms.has('appointments.view_all') ||
    perms.has('invoices.view_all') ||
    perms.has('users.view');
  return {
    userId: req.auth!.userId,
    canViewAll,
    canUpdateSummary: perms.has('visits.update_summary'),
  };
}

export async function listVisitsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = validateSchema(visitListQuerySchema, req.query);
    const scope = buildVisitScope(req);
    const result = await visitsService.listVisits(
      {
        ...query,
        scopedDoctorId: scope.canViewAll ? null : scope.userId,
      },
      scope,
    );
    sendSuccess(res, {
      message: 'Visits fetched successfully.',
      data: result.items,
      meta: result.meta,
    });
  } catch (error) {
    next(error);
  }
}

export async function getVisitController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const visit = await visitsService.getVisitById(id, buildVisitScope(req));
    sendSuccess(res, {
      message: 'Visit fetched successfully.',
      data: visit,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateVisitSummaryController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const body = validateSchema(updateVisitSummarySchema, req.body);
    const updated = await visitsService.updateVisitSummary(
      id,
      body.summary,
      buildVisitScope(req),
      { ipAddress: req.clientIp, userAgent: req.userAgent },
    );
    sendSuccess(res, {
      message: 'Visit summary updated successfully.',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}
