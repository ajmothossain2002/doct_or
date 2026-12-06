import { NextFunction, Request, Response } from 'express';
import { AppError } from '../../shared/errors/AppError';
import { sendSuccess } from '../../shared/utils/response';
import { uuidSchema, validateSchema } from '../../shared/validators/common';
import { usersService } from './users.service';
import {
  createUserSchema,
  replaceUserRolesSchema,
  updateUserSchema,
  updateUserStatusSchema,
  userListQuerySchema,
} from './users.validator';

export async function listUsersController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const query = validateSchema(userListQuerySchema, req.query);
    const result = await usersService.listUsers(query);
    sendSuccess(res, {
      message: 'Users fetched successfully.',
      data: result.items,
      meta: result.meta,
    });
  } catch (error) {
    next(error);
  }
}

export async function getUserController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const user = await usersService.getUserById(id);
    sendSuccess(res, {
      message: 'User fetched successfully.',
      data: user,
    });
  } catch (error) {
    next(error);
  }
}

export async function createUserController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const body = validateSchema(createUserSchema, req.body);
    const created = await usersService.createUser(body, req.auth!.userId, {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    sendSuccess(res, {
      statusCode: 201,
      message: 'User created successfully.',
      data: created,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateUserController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const body = validateSchema(updateUserSchema, req.body);
    const updated = await usersService.updateUser(id, body, req.auth!.userId, {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    sendSuccess(res, {
      message: 'User updated successfully.',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

export async function updateUserStatusController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const body = validateSchema(updateUserStatusSchema, req.body);

    const requiredPerm = body.isActive ? 'users.activate' : 'users.deactivate';
    if (!req.auth!.permissions.has(requiredPerm)) {
      throw new AppError(403, 'FORBIDDEN', `Missing required permission: ${requiredPerm}`);
    }

    const updated = await usersService.updateUserStatus(id, body.isActive, req.auth!.userId, {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });

    sendSuccess(res, {
      message: body.isActive ? 'User activated successfully.' : 'User deactivated successfully.',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}

export async function replaceUserRolesController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const id = validateSchema(uuidSchema, req.params.id);
    const body = validateSchema(replaceUserRolesSchema, req.body);
    const updated = await usersService.replaceUserRoles(id, body.roleIds, req.auth!.userId, {
      ipAddress: req.clientIp,
      userAgent: req.userAgent,
    });
    sendSuccess(res, {
      message: 'User roles updated successfully.',
      data: updated,
    });
  } catch (error) {
    next(error);
  }
}
