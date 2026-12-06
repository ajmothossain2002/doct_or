import { PoolClient } from 'pg';
import { pool } from '../../config/database';
import { RoleDetail, RoleRow } from './roles.types';

interface DbRoleQueryRow {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  is_system_role: boolean;
  permission_count: string;
  user_count: string;
  created_at: Date;
  updated_at: Date;
}

function mapRoleRow(row: DbRoleQueryRow): RoleRow {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    isSystemRole: row.is_system_role,
    permissionCount: Number(row.permission_count),
    userCount: Number(row.user_count),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export class RolesRepository {
  async list(client?: PoolClient): Promise<RoleRow[]> {
    const db = client ?? pool;
    const { rows } = await db.query<DbRoleQueryRow>(
      `SELECT r.id, r.name, r.slug, r.description, r.is_system_role,
              r.created_at, r.updated_at,
              COUNT(DISTINCT rp.permission_id)::text AS permission_count,
              COUNT(DISTINCT ur.user_id)::text AS user_count
       FROM roles r
       LEFT JOIN role_permissions rp ON rp.role_id = r.id
       LEFT JOIN user_roles ur ON ur.role_id = r.id
       GROUP BY r.id
       ORDER BY r.is_system_role DESC, r.name ASC`,
    );
    return rows.map(mapRoleRow);
  }

  async findById(roleId: string, client?: PoolClient): Promise<RoleDetail | null> {
    const db = client ?? pool;
    const { rows } = await db.query<DbRoleQueryRow>(
      `SELECT r.id, r.name, r.slug, r.description, r.is_system_role,
              r.created_at, r.updated_at,
              COUNT(DISTINCT rp.permission_id)::text AS permission_count,
              COUNT(DISTINCT ur.user_id)::text AS user_count
       FROM roles r
       LEFT JOIN role_permissions rp ON rp.role_id = r.id
       LEFT JOIN user_roles ur ON ur.role_id = r.id
       WHERE r.id = $1::uuid
       GROUP BY r.id`,
      [roleId],
    );
    const role = rows[0];
    if (!role) return null;

    const permsRes = await db.query<{
      id: string;
      module: string;
      action: string;
      permission_key: string;
      description: string | null;
    }>(
      `SELECT p.id, p.module, p.action, p.permission_key, p.description
       FROM role_permissions rp
       JOIN permissions p ON p.id = rp.permission_id
       WHERE rp.role_id = $1::uuid
       ORDER BY p.module ASC, p.action ASC`,
      [roleId],
    );

    return {
      ...mapRoleRow(role),
      permissions: permsRes.rows.map((p) => ({
        id: p.id,
        module: p.module,
        action: p.action,
        permissionKey: p.permission_key,
        description: p.description,
      })),
    };
  }

  async create(
    input: { name: string; slug: string; description: string | null; actorId: string },
    client: PoolClient,
  ): Promise<RoleRow> {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO roles (name, slug, description, is_system_role, created_by, updated_by)
       VALUES ($1, $2, $3, false, $4::uuid, $4::uuid)
       RETURNING id`,
      [input.name, input.slug, input.description, input.actorId],
    );
    const created = await this.findById(rows[0]!.id, client);
    return created!;
  }

  async update(
    roleId: string,
    input: { name?: string; description?: string | null; actorId: string },
    client: PoolClient,
  ): Promise<void> {
    await client.query(
      `UPDATE roles
       SET name = COALESCE($2, name),
           description = CASE WHEN $3::boolean THEN $4 ELSE description END,
           updated_by = $5::uuid,
           updated_at = now()
       WHERE id = $1::uuid`,
      [
        roleId,
        input.name ?? null,
        input.description !== undefined,
        input.description ?? null,
        input.actorId,
      ],
    );
  }

  async delete(roleId: string, client: PoolClient): Promise<void> {
    await client.query('DELETE FROM roles WHERE id = $1::uuid', [roleId]);
  }

  async findValidPermissionIds(permissionIds: string[], client: PoolClient): Promise<string[]> {
    if (permissionIds.length === 0) return [];
    const { rows } = await client.query<{ id: string }>(
      'SELECT id FROM permissions WHERE id = ANY($1::uuid[])',
      [permissionIds],
    );
    return rows.map((r) => r.id);
  }

  async replacePermissions(
    roleId: string,
    permissionIds: string[],
    actorId: string,
    client: PoolClient,
  ): Promise<void> {
    await client.query('DELETE FROM role_permissions WHERE role_id = $1::uuid', [roleId]);
    if (permissionIds.length > 0) {
      await client.query(
        `INSERT INTO role_permissions (role_id, permission_id, assigned_by)
         SELECT $1::uuid, pid, $3::uuid
         FROM unnest($2::uuid[]) AS pid`,
        [roleId, permissionIds, actorId],
      );
    }
    await client.query('UPDATE roles SET updated_by = $2::uuid, updated_at = now() WHERE id = $1::uuid', [
      roleId,
      actorId,
    ]);
  }
}

export const rolesRepository = new RolesRepository();
