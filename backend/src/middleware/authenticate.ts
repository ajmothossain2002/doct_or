import { NextFunction, Request, Response } from 'express';
import { query } from '../config/database';
import { AppError } from '../shared/errors/AppError';
import { verifyAccessToken } from '../shared/security/jwt';

interface AuthRow {
  id: string;
  email: string;
  full_name: string;
  is_active: boolean;
  deleted_at: Date | null;
  role_slug: string | null;
  permission_key: string | null;
}

export async function authenticate(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required.');
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication token is missing.');
    }

    let sub: string;
    try {
      const payload = verifyAccessToken(token);
      sub = payload.sub;
    } catch {
      throw new AppError(401, 'INVALID_TOKEN', 'Authentication token is invalid or expired.');
    }

    const { rows } = await query<AuthRow>(
      `SELECT u.id, u.email, u.full_name, u.is_active, u.deleted_at,
              r.slug AS role_slug, p.permission_key
       FROM users u
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       LEFT JOIN roles r ON r.id = ur.role_id
       LEFT JOIN role_permissions rp ON rp.role_id = r.id
       LEFT JOIN permissions p ON p.id = rp.permission_id
       WHERE u.id = $1::uuid`,
      [sub],
    );

    if (rows.length === 0 || rows[0]!.deleted_at !== null) {
      throw new AppError(401, 'ACCOUNT_NOT_FOUND', 'User account is unavailable.');
    }

    if (!rows[0]!.is_active) {
      throw new AppError(403, 'ACCOUNT_INACTIVE', 'This account has been deactivated.');
    }

    const roles = new Set<string>();
    const permissions = new Set<string>();
    for (const row of rows) {
      if (row.role_slug) roles.add(row.role_slug);
      if (row.permission_key) permissions.add(row.permission_key);
    }

    req.auth = {
      userId: rows[0]!.id,
      email: rows[0]!.email,
      fullName: rows[0]!.full_name,
      roles: Array.from(roles),
      permissions,
    };

    next();
  } catch (error) {
    next(error);
  }
}
