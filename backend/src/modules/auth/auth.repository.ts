import { PoolClient } from 'pg';
import { pool } from '../../config/database';
import { AuthUserSummary } from './auth.types';

export interface DbUserAuthRow {
  id: string;
  email: string;
  phone: string | null;
  full_name: string;
  password_hash: string;
  is_active: boolean;
  is_verified: boolean;
  last_login_at: Date | null;
  deleted_at: Date | null;
}

export interface DbRefreshTokenRow {
  id: string;
  user_id: string;
  family_id: string;
  expires_at: Date;
  revoked_at: Date | null;
  reuse_detected_at: Date | null;
}

export class AuthRepository {
  async findUserByEmail(email: string, client?: PoolClient): Promise<DbUserAuthRow | null> {
    const db = client ?? pool;
    const { rows } = await db.query<DbUserAuthRow>(
      `SELECT id, email, phone, full_name, password_hash, is_active, is_verified, last_login_at, deleted_at
       FROM users
       WHERE LOWER(email) = LOWER($1)
       LIMIT 1`,
      [email],
    );
    return rows[0] ?? null;
  }

  async findUserById(userId: string, client?: PoolClient): Promise<DbUserAuthRow | null> {
    const db = client ?? pool;
    const { rows } = await db.query<DbUserAuthRow>(
      `SELECT id, email, phone, full_name, password_hash, is_active, is_verified, last_login_at, deleted_at
       FROM users
       WHERE id = $1::uuid
       LIMIT 1`,
      [userId],
    );
    return rows[0] ?? null;
  }

  async getUserSummary(userId: string, client?: PoolClient): Promise<AuthUserSummary | null> {
    const db = client ?? pool;
    const userRes = await db.query<Omit<DbUserAuthRow, 'password_hash'>>(
      `SELECT id, email, phone, full_name, is_active, is_verified, last_login_at, deleted_at
       FROM users
       WHERE id = $1::uuid AND deleted_at IS NULL
       LIMIT 1`,
      [userId],
    );

    const user = userRes.rows[0];
    if (!user) return null;

    const rolesRes = await db.query<{ id: string; name: string; slug: string }>(
      `SELECT r.id, r.name, r.slug
       FROM user_roles ur
       JOIN roles r ON r.id = ur.role_id
       WHERE ur.user_id = $1::uuid
       ORDER BY r.name ASC`,
      [userId],
    );
    const permsRes = await db.query<{ permission_key: string }>(
      `SELECT DISTINCT p.permission_key
       FROM user_roles ur
       JOIN role_permissions rp ON rp.role_id = ur.role_id
       JOIN permissions p ON p.id = rp.permission_id
       WHERE ur.user_id = $1::uuid
       ORDER BY p.permission_key ASC`,
      [userId],
    );
    const docRes = await db.query<{
      id: string;
      doctor_code: string;
      specialization: string | null;
      qualification: string | null;
      registration_number: string | null;
    }>(
      `SELECT id, doctor_code, specialization, qualification, registration_number
       FROM doctor_profiles
       WHERE user_id = $1::uuid
       LIMIT 1`,
      [userId],
    );

    const doc = docRes.rows[0];

    return {
      id: user.id,
      email: user.email,
      phone: user.phone,
      fullName: user.full_name,
      isActive: user.is_active,
      isVerified: user.is_verified,
      lastLoginAt: user.last_login_at ? user.last_login_at.toISOString() : null,
      roles: rolesRes.rows,
      permissions: permsRes.rows.map((p) => p.permission_key),
      doctorProfile: doc
        ? {
            id: doc.id,
            doctorCode: doc.doctor_code,
            specialization: doc.specialization,
            qualification: doc.qualification,
            registrationNumber: doc.registration_number,
          }
        : null,
    };
  }

  async updateLastLogin(userId: string, client: PoolClient): Promise<void> {
    await client.query('UPDATE users SET last_login_at = now() WHERE id = $1::uuid', [userId]);
  }

  async insertRefreshToken(
    params: {
      userId: string;
      tokenHash: string;
      familyId: string;
      jti: string;
      expiresAt: Date;
    },
    client: PoolClient,
  ): Promise<string> {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO refresh_tokens (user_id, token_hash, family_id, jti, expires_at)
       VALUES ($1::uuid, $2, $3::uuid, $4::uuid, $5)
       RETURNING id`,
      [params.userId, params.tokenHash, params.familyId, params.jti, params.expiresAt],
    );
    return rows[0]!.id;
  }

  async findRefreshTokenByHash(
    tokenHash: string,
    client?: PoolClient,
    forUpdate = false,
  ): Promise<DbRefreshTokenRow | null> {
    const db = client ?? pool;
    const lockClause = forUpdate ? 'FOR UPDATE' : '';
    const { rows } = await db.query<DbRefreshTokenRow>(
      `SELECT id, user_id, family_id, expires_at, revoked_at, reuse_detected_at
       FROM refresh_tokens
       WHERE token_hash = $1
       LIMIT 1
       ${lockClause}`,
      [tokenHash],
    );
    return rows[0] ?? null;
  }

  async markRefreshTokenReplaced(
    tokenId: string,
    replacedByTokenId: string,
    client: PoolClient,
  ): Promise<void> {
    await client.query(
      `UPDATE refresh_tokens
       SET revoked_at = now(), replaced_by_token_id = $2::uuid
       WHERE id = $1::uuid`,
      [tokenId, replacedByTokenId],
    );
  }

  async revokeRefreshTokenById(tokenId: string, client: PoolClient): Promise<void> {
    await client.query(
      `UPDATE refresh_tokens
       SET revoked_at = COALESCE(revoked_at, now())
       WHERE id = $1::uuid`,
      [tokenId],
    );
  }

  async revokeTokenFamily(familyId: string, markReuse: boolean, client: PoolClient): Promise<void> {
    await client.query(
      `UPDATE refresh_tokens
       SET revoked_at = COALESCE(revoked_at, now()),
           reuse_detected_at = CASE WHEN $2 THEN COALESCE(reuse_detected_at, now()) ELSE reuse_detected_at END
       WHERE family_id = $1::uuid`,
      [familyId, markReuse],
    );
  }

  async revokeAllUserTokens(userId: string, client: PoolClient): Promise<void> {
    await client.query(
      `UPDATE refresh_tokens
       SET revoked_at = COALESCE(revoked_at, now())
       WHERE user_id = $1::uuid AND revoked_at IS NULL`,
      [userId],
    );
  }

  async updatePasswordHash(userId: string, passwordHash: string, client: PoolClient): Promise<void> {
    await client.query(
      `UPDATE users
       SET password_hash = $2, updated_at = now(), updated_by = $1::uuid
       WHERE id = $1::uuid`,
      [userId, passwordHash],
    );
  }
}

export const authRepository = new AuthRepository();
