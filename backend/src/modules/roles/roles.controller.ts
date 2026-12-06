import { NextFunction, Request, Response } from 'express';
import { sendSuccess } from '../../shared/utils/response';
import { uuidSchema, validateSchema } from '../../shared/validators/common';
import { rolesService } from './roles.service';
import {
  createRoleSchema,
  replaceRolePermissionsSchema,
  updateRoleSchema,
} from './roles.validator';

export async function listRolesController(_req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const roles = await rolesService.listRoles();
    sendSuccess(res, { message: 'Roles fetched successfully.', data: roles });
  } catch (error) {
    next(error);
  }
}

export async function getRoleController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const role = await rolesService.getRoleById(id);
    sendSuccess(res, { message: 'Role fetched successfully.', data: role });
  } catch (error) {
    next(error);
  }
}

export async function createRoleController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = validateSchema(createRoleSchema, req.body);
    const created = await rolesService.createRole(body, req.auth!.userId, {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    sendSuccess(res, { statusCode: 201, message: 'Role created successfully.', data: created });
  } catch (error) {
    next(error);
  }
}

export async function updateRoleController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const body = validateSchema(updateRoleSchema, req.body);
    const updated = await rolesService.updateRole(id, body, req.auth!.userId, {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    sendSuccess(res, { message: 'Role updated successfully.', data: updated });
  } catch (error) {
    next(error);
  }
}

export async function deleteRoleController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    await rolesService.deleteRole(id, req.auth!.userId, {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    sendSuccess(res, { message: 'Role deleted successfully.', data: null });
  } catch (error) {
    next(error);
  }
}

export async function replaceRolePermissionsController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const body = validateSchema(replaceRolePermissionsSchema, req.body);
    const updated = await rolesService.replaceRolePermissions(id, body.permissionIds, req.auth!.userId, {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    sendSuccess(res, { message: 'Role permissions updated successfully.', data: updated });
  } catch (error) {
    next(error);
  }
}
