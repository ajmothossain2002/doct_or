import { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../shared/utils/response';
import { permissionsService } from './permissions.service';

export async function listPermissionsController(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const items = await permissionsService.listAll();
    sendSuccess(res, {
      message: 'Permissions fetched successfully.',
      data: items,
    });
  } catch (error) {
    next(error);
  }
}

export async function listPermissionModulesController(
  _req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const grouped = await permissionsService.listByModule();
    sendSuccess(res, {
      message: 'Permission modules fetched successfully.',
      data: grouped,
    });
  } catch (error) {
    next(error);
  }
}
