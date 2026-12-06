import { PoolClient } from 'pg';
import { pool } from '../../config/database';
import { DoctorProfileSummary, UserListFilter, UserRoleSummary, UserSummary } from './users.types';

interface DbUserRow {
  id: string;
  email: string;
  phone: string | null;
  full_name: string;
  is_active: boolean;
  is_verified: boolean;
  last_login_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export class UsersRepository {
  private async hydrateUsers(rows: DbUserRow[], client?: PoolClient): Promise<UserSummary[]> {
    if (rows.length === 0) return [];
    const db = client ?? pool;
    const userIds = rows.map((r) => r.id);

    const rolesRes = await db.query<{ user_id: string; id: string; name: string; slug: string }>(
      `SELECT ur.user_id, r.id, r.name, r.slug
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE ur.user_id = ANY($1::uuid[])
       ORDER BY r.name ASC`,
      [userIds],
    );
    const profilesRes = await db.query<{
      id: string;
      user_id: string;
      doctor_code: string;
      specialization: string | null;
      qualification: string | null;
      registration_number: string | null;
    }>(
      `SELECT id, user_id, doctor_code, specialization, qualification, registration_number
       FROM doctor_profiles
       WHERE user_id = ANY($1::uuid[])`,
      [userIds],
    );

    const rolesMap = new Map<string, UserRoleSummary[]>();
    for (const r of rolesRes.rows) {
      const list = rolesMap.get(r.user_id) ?? [];
      list.push({ id: r.id, name: r.name, slug: r.slug });
      rolesMap.set(r.user_id, list);
    }

    const profileMap = new Map<string, DoctorProfileSummary>();
    for (const p of profilesRes.rows) {
      profileMap.set(p.user_id, {
        id: p.id,
        doctorCode: p.doctor_code,
        specialization: p.specialization,
        qualification: p.qualification,
        registrationNumber: p.registration_number,
      });
    }

    return rows.map((row) => ({
      id: row.id,
      email: row.email,
      phone: row.phone,
      fullName: row.full_name,
      isActive: row.is_active,
      isVerified: row.is_verified,
      lastLoginAt: row.last_login_at ? row.last_login_at.toISOString() : null,
      createdAt: row.created_at.toISOString(),
      updatedAt: row.updated_at.toISOString(),
      roles: rolesMap.get(row.id) ?? [],
      doctorProfile: profileMap.get(row.id) ?? null,
    }));
  }

  async list(filter: UserListFilter): Promise<{ items: UserSummary[]; total: number }> {
    const where: string[] = ['u.deleted_at IS NULL'];
    const params: unknown[] = [];

    if (filter.status === 'active') {
      where.push('u.is_active = true');
    } else if (filter.status === 'inactive') {
      where.push('u.is_active = false');
    }

    if (filter.search) {
      params.push(`%${filter.search}%`);
      where.push(
        `(u.full_name ILIKE $${params.length} OR u.email ILIKE $${params.length} OR COALESCE(u.phone, '') ILIKE $${params.length} OR EXISTS (
          SELECT 1 FROM doctor_profiles dp WHERE dp.user_id = u.id AND dp.doctor_code ILIKE $${params.length}
        ))`,
      );
    }

    if (filter.roleSlug) {
      params.push(filter.roleSlug);
      where.push(
        `EXISTS (
          SELECT 1 FROM user_roles ur
          JOIN roles r ON r.id = ur.role_id
          WHERE ur.user_id = u.id AND r.slug = $${params.length}
        )`,
      );
    }

    const whereSql = `WHERE ${where.join(' AND ')}`;
    const offset = (filter.page - 1) * filter.limit;

    const [itemsRes, countRes] = await Promise.all([
      pool.query<DbUserRow>(
        `SELECT u.id, u.email, u.phone, u.full_name, u.is_active, u.is_verified,
                u.last_login_at, u.created_at, u.updated_at
         FROM users u
         ${whereSql}
         ORDER BY u.created_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, filter.limit, offset],
      ),
      pool.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total FROM users u ${whereSql}`,
        params,
      ),
    ]);

    const items = await this.hydrateUsers(itemsRes.rows);
    return {
      items,
      total: Number(countRes.rows[0]?.total ?? 0),
    };
  }

  async findById(userId: string, client?: PoolClient): Promise<UserSummary | null> {
    const db = client ?? pool;
    const { rows } = await db.query<DbUserRow>(
      `SELECT id, email, phone, full_name, is_active, is_verified,
              last_login_at, created_at, updated_at
       FROM users
       WHERE id = $1::uuid AND deleted_at IS NULL
       LIMIT 1`,
      [userId],
    );
    const hydrated = await this.hydrateUsers(rows, client);
    return hydrated[0] ?? null;
  }

  async findRolesByIds(roleIds: string[], client: PoolClient): Promise<UserRoleSummary[]> {
    const { rows } = await client.query<UserRoleSummary>(
      'SELECT id, name, slug FROM roles WHERE id = ANY($1::uuid[])',
      [roleIds],
    );
    return rows;
  }

  async countActiveSuperAdminsForUpdate(client: PoolClient): Promise<number> {
    const { rows } = await client.query<{ id: string }>(
      `SELECT u.id
       FROM users u
       JOIN user_roles ur ON ur.user_id = u.id
       JOIN roles r ON r.id = ur.role_id
       WHERE r.slug = 'SUPER_ADMIN' AND u.is_active = true AND u.deleted_at IS NULL
       FOR UPDATE`,
    );
    return rows.length;
  }

  async createUser(
    input: {
      email: string;
      phone: string | null;
      fullName: string;
      passwordHash: string;
      isActive: boolean;
      isVerified: boolean;
      actorId: string;
    },
    client: PoolClient,
  ): Promise<string> {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO users (
        email, phone, full_name, password_hash, is_active, is_verified, created_by, updated_by
      ) VALUES ($1, $2, $3, $4, $5, $6, $7::uuid, $7::uuid)
      RETURNING id`,
      [
        input.email,
        input.phone,
        input.fullName,
        input.passwordHash,
        input.isActive,
        input.isVerified,
        input.actorId,
      ],
    );
    return rows[0]!.id;
  }

  async updateUser(
    userId: string,
    input: {
      email?: string;
      phone?: string | null;
      fullName?: string;
      isVerified?: boolean;
      actorId: string;
    },
    client: PoolClient,
  ): Promise<void> {
    await client.query(
      `UPDATE users
       SET email = COALESCE($2, email),
           phone = CASE WHEN $3::boolean THEN $4 ELSE phone END,
           full_name = COALESCE($5, full_name),
           is_verified = COALESCE($6, is_verified),
           updated_by = $7::uuid,
           updated_at = now()
       WHERE id = $1::uuid AND deleted_at IS NULL`,
      [
        userId,
        input.email ?? null,
        input.phone !== undefined,
        input.phone ?? null,
        input.fullName ?? null,
        input.isVerified ?? null,
        input.actorId,
      ],
    );
  }

  async updateUserStatus(
    userId: string,
    isActive: boolean,
    actorId: string,
    client: PoolClient,
  ): Promise<void> {
    await client.query(
      `UPDATE users
       SET is_active = $2, updated_by = $3::uuid, updated_at = now()
       WHERE id = $1::uuid AND deleted_at IS NULL`,
      [userId, isActive, actorId],
    );
    if (!isActive) {
      await client.query(
        `UPDATE refresh_tokens
         SET revoked_at = COALESCE(revoked_at, now())
         WHERE user_id = $1::uuid AND revoked_at IS NULL`,
        [userId],
      );
    }
  }

  async replaceUserRoles(
    userId: string,
    roleIds: string[],
    actorId: string,
    client: PoolClient,
  ): Promise<void> {
    await client.query('DELETE FROM user_roles WHERE user_id = $1::uuid', [userId]);
    await client.query(
      `INSERT INTO user_roles (user_id, role_id, assigned_by)
       SELECT $1::uuid, rid, $3::uuid
       FROM unnest($2::uuid[]) AS rid`,
      [userId, roleIds, actorId],
    );
    await client.query('UPDATE users SET updated_by = $2::uuid, updated_at = now() WHERE id = $1::uuid', [
      userId,
      actorId,
    ]);
  }

  async upsertDoctorProfile(
    userId: string,
    profile: {
      doctorCode: string;
      specialization?: string | null;
      qualification?: string | null;
      registrationNumber?: string | null;
    },
    actorId: string,
    client: PoolClient,
  ): Promise<void> {
    await client.query(
      `INSERT INTO doctor_profiles (
        user_id, doctor_code, specialization, qualification, registration_number, created_by, updated_by
      ) VALUES ($1::uuid, $2, $3, $4, $5, $6::uuid, $6::uuid)
      ON CONFLICT (user_id) DO UPDATE SET
        doctor_code = EXCLUDED.doctor_code,
        specialization = EXCLUDED.specialization,
        qualification = EXCLUDED.qualification,
        registration_number = EXCLUDED.registration_number,
        updated_by = EXCLUDED.updated_by,
        updated_at = now()`,
      [
        userId,
        profile.doctorCode.trim(),
        profile.specialization ?? null,
        profile.qualification ?? null,
        profile.registrationNumber ?? null,
        actorId,
      ],
    );
  }
}

export const usersRepository = new UsersRepository();
