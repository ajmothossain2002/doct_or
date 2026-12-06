import { pool } from '../../config/database';

export interface PermissionRow {
  id: string;
  module: string;
  action: string;
  permissionKey: string;
  description: string | null;
}

export class PermissionsRepository {
  async listAll(): Promise<PermissionRow[]> {
    const { rows } = await pool.query<{
      id: string;
      module: string;
      action: string;
      permission_key: string;
      description: string | null;
    }>(
      `SELECT id, module, action, permission_key, description
       FROM permissions
       ORDER BY module ASC, action ASC`,
    );

    return rows.map((row) => ({
      id: row.id,
      module: row.module,
      action: row.action,
      permissionKey: row.permission_key,
      description: row.description,
    }));
  }
}

export const permissionsRepository = new PermissionsRepository();
