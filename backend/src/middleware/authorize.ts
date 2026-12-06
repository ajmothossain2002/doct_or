import { NextFunction, Request, Response } from 'express';
import { AppError } from '../shared/errors/AppError';

export function requirePermission(...requiredKeys: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required.'));
      return;
    }

    const hasAll = requiredKeys.every((key) => req.auth!.permissions.has(key));
    if (!hasAll) {
      next(new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action.'));
      return;
    }

    next();
  };
}

export function requireAnyPermission(...candidateKeys: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required.'));
      return;
    }

    const hasAny = candidateKeys.some((key) => req.auth!.permissions.has(key));
    if (!hasAny) {
      next(new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action.'));
      return;
    }

    next();
  };
}

/**
 * Enforces doctor-level record ownership in backend services/controllers.
 * Admin-level permission bypass only applies when explicit adminScopePermission is present.
 */
export function assertDoctorRecordAccess(
  req: Request,
  recordDoctorId: string,
  adminScopePermission?: string,
): void {
  if (!req.auth) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
  }
  if (adminScopePermission && req.auth.permissions.has(adminScopePermission)) {
    return;
  }
  if (req.auth.userId !== recordDoctorId) {
    throw new AppError(403, 'OWNERSHIP_FORBIDDEN', 'You are not authorized to access this record.');
  }
}
