import { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../shared/utils/response';
import { uuidSchema, validateSchema } from '../../shared/validators/common';
import { ServiceActorScope, servicesService } from './services.service';
import {
  createServiceSchema,
  serviceListQuerySchema,
  updateServiceSchema,
} from './services.validator';

function buildServiceScope(req: Request): ServiceActorScope {
  const perms = req.auth!.permissions;
  const canViewAll = perms.has('services.view_all') || perms.has('users.view');
  return {
    userId: req.auth!.userId,
    canViewAll,
    canRestore: perms.has('services.restore'),
  };
}

export async function listServicesController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const query = validateSchema(serviceListQuerySchema, req.query);
    const scope = buildServiceScope(req);
    const result = await servicesService.listServices(
      {
        ...query,
        scopedDoctorId: scope.canViewAll ? null : scope.userId,
      },
      scope,
    );
    sendSuccess(res, {
      message: 'Services fetched successfully.',
      data: result.items,
      meta: result.meta,
    });
  } catch (error) {
    next(error);
  }
}

export async function getServiceController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const service = await servicesService.getServiceById(id, buildServiceScope(req));
    sendSuccess(res, {
      message: 'Service fetched successfully.',
      data: service,
    });
  } catch (error) {
    next(error);
  }
}

export async function createServiceController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const body = validateSchema(createServiceSchema, req.body);
    const created = await servicesService.createService(body, buildServiceScope(req), {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    sendSuccess(res, {
      statusCode: 201,
      message: 'Service created successfully.',
      data: created,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateServiceController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const body = validateSchema(updateServiceSchema, req.body);
    const updated = await servicesService.updateService(id, body, buildServiceScope(req), {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    sendSuccess(res, {
      message: 'Service updated successfully.',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

export async function deleteServiceController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const updated = await servicesService.deleteService(id, buildServiceScope(req), {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    sendSuccess(res, {
      message: 'Service deleted successfully.',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

export async function restoreServiceController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const updated = await servicesService.restoreService(id, buildServiceScope(req), {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    sendSuccess(res, {
      message: 'Service restored successfully.',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}
