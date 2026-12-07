import { PoolClient } from 'pg';
import { pool } from '../../config/database';
import { ServiceListFilter, ServiceRecord, ServiceSortBy } from './services.types';

interface DbServiceRow {
  id: string;
  service_code: string;
  name: string;
  description: string | null;
  price_per_day: string;
  doctor_id: string | null;
  doctor_name: string | null;
  is_active: boolean;
  deleted_at: Date | null;
  deleted_by: string | null;
  created_at: Date;
  updated_at: Date;
  created_by: string | null;
  updated_by: string | null;
}

const SERVICE_SELECT = `
  SELECT s.id,
         s.service_code,
         s.name,
         s.description,
         s.price_per_day::text,
         s.doctor_id,
         u.full_name AS doctor_name,
         s.is_active,
         s.deleted_at,
         s.deleted_by,
         s.created_at,
         s.updated_at,
         s.created_by,
         s.updated_by
  FROM services s
  LEFT JOIN users u ON u.id = s.doctor_id
`;

const SORT_COLUMNS: Record<ServiceSortBy, string> = {
  updated_at: 's.updated_at',
  created_at: 's.created_at',
  name: 'LOWER(s.name)',
  price_per_day: 's.price_per_day',
  service_code: 's.service_code',
};

function mapService(row: DbServiceRow): ServiceRecord {
  return {
    id: row.id,
    serviceCode: row.service_code,
    name: row.name,
    description: row.description,
    pricePerDay: Number(row.price_per_day).toFixed(2),
    doctorId: row.doctor_id,
    doctorName: row.doctor_name,
    isActive: row.is_active,
    isDeleted: Boolean(row.deleted_at),
    deletedAt: row.deleted_at ? row.deleted_at.toISOString() : null,
    deletedBy: row.deleted_by,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    createdBy: row.created_by,
    updatedBy: row.updated_by,
  };
}

export class ServicesRepository {
  async generateNextServiceCode(client: PoolClient): Promise<string> {
    const { rows } = await client.query<{ code: string }>(
      `SELECT 'SRV-' || TO_CHAR(NOW() AT TIME ZONE 'Asia/Kolkata', 'YYYY') || '-' ||
              LPAD(nextval('service_code_seq')::text, 6, '0') AS code`,
    );
    return rows[0]!.code;
  }

  async verifyActiveDoctor(userId: string, client: PoolClient): Promise<boolean> {
    const { rows } = await client.query<{ id: string }>(
      `SELECT u.id
       FROM users u
       JOIN user_roles ur ON ur.user_id = u.id
       JOIN roles r ON r.id = ur.role_id
       WHERE u.id = $1::uuid
         AND u.is_active = true
         AND u.deleted_at IS NULL
         AND r.slug = 'DOCTOR'
       LIMIT 1`,
      [userId],
    );
    return rows.length > 0;
  }

  async findActiveDuplicateName(
    name: string,
    doctorId: string | null,
    excludeServiceId?: string,
    client?: PoolClient,
  ): Promise<boolean> {
    const db = client ?? pool;
    const params: unknown[] = [name.trim().toLowerCase(), doctorId];
    let excludeSql = '';
    if (excludeServiceId) {
      params.push(excludeServiceId);
      excludeSql = `AND id <> $3::uuid`;
    }

    const { rows } = await db.query<{ id: string }>(
      `SELECT id
       FROM services
       WHERE deleted_at IS NULL
         AND LOWER(name) = $1
         AND COALESCE(doctor_id, '00000000-0000-0000-0000-000000000000'::uuid) =
             COALESCE($2::uuid, '00000000-0000-0000-0000-000000000000'::uuid)
         ${excludeSql}
       LIMIT 1`,
      params,
    );
    return rows.length > 0;
  }

  async list(filter: ServiceListFilter): Promise<{ items: ServiceRecord[]; total: number }> {
    const where: string[] = [];
    const params: unknown[] = [];

    if (filter.scopedDoctorId) {
      params.push(filter.scopedDoctorId);
      where.push(`(s.doctor_id IS NULL OR s.doctor_id = $${params.length}::uuid)`);
    } else if (filter.doctorId) {
      params.push(filter.doctorId);
      where.push(`s.doctor_id = $${params.length}::uuid`);
    }

    if (filter.status === 'active') {
      where.push('s.deleted_at IS NULL');
    } else if (filter.status === 'deleted') {
      where.push('s.deleted_at IS NOT NULL');
    }

    if (filter.activeOnly) {
      where.push('s.is_active = true');
      where.push('s.deleted_at IS NULL');
    }

    if (filter.search) {
      params.push(`%${filter.search}%`);
      where.push(
        `(s.name ILIKE $${params.length} OR s.service_code ILIKE $${params.length} OR COALESCE(s.description, '') ILIKE $${params.length})`,
      );
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const offset = (filter.page - 1) * filter.limit;
    const sortCol = SORT_COLUMNS[filter.sortBy];
    const sortDir = filter.sortOrder === 'asc' ? 'ASC' : 'DESC';

    const [itemsRes, countRes] = await Promise.all([
      pool.query<DbServiceRow>(
        `${SERVICE_SELECT}
         ${whereSql}
         ORDER BY ${sortCol} ${sortDir}, s.id ASC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, filter.limit, offset],
      ),
      pool.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total
         FROM services s
         ${whereSql}`,
        params,
      ),
    ]);

    return {
      items: itemsRes.rows.map(mapService),
      total: Number(countRes.rows[0]?.total ?? 0),
    };
  }

  async findById(
    serviceId: string,
    client?: PoolClient,
    forUpdate = false,
  ): Promise<ServiceRecord | null> {
    const db = client ?? pool;
    const lockSql = forUpdate ? 'FOR UPDATE OF s' : '';
    const { rows } = await db.query<DbServiceRow>(
      `${SERVICE_SELECT}
       WHERE s.id = $1::uuid
       LIMIT 1
       ${lockSql}`,
      [serviceId],
    );
    return rows[0] ? mapService(rows[0]) : null;
  }

  async create(
    input: {
      serviceCode: string;
      name: string;
      description: string | null;
      pricePerDay: string;
      doctorId: string | null;
      isActive: boolean;
      actorId: string;
    },
    client: PoolClient,
  ): Promise<string> {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO services (
         service_code, name, description, price_per_day,
         doctor_id, is_active, created_by, updated_by
       ) VALUES ($1, $2, $3, $4::numeric, $5::uuid, $6, $7::uuid, $7::uuid)
       RETURNING id`,
      [
        input.serviceCode,
        input.name,
        input.description,
        input.pricePerDay,
        input.doctorId,
        input.isActive,
        input.actorId,
      ],
    );
    return rows[0]!.id;
  }

  async update(
    serviceId: string,
    input: {
      name?: string;
      description?: string | null;
      pricePerDay?: string;
      isActive?: boolean;
      actorId: string;
    },
    client: PoolClient,
  ): Promise<void> {
    const sets: string[] = ['updated_at = now()', 'updated_by = $2::uuid'];
    const params: unknown[] = [serviceId, input.actorId];

    if (input.name !== undefined) {
      params.push(input.name);
      sets.push(`name = $${params.length}`);
    }
    if (input.description !== undefined) {
      params.push(input.description);
      sets.push(`description = $${params.length}`);
    }
    if (input.pricePerDay !== undefined) {
      params.push(input.pricePerDay);
      sets.push(`price_per_day = $${params.length}::numeric`);
    }
    if (input.isActive !== undefined) {
      params.push(input.isActive);
      sets.push(`is_active = $${params.length}`);
    }

    await client.query(`UPDATE services SET ${sets.join(', ')} WHERE id = $1::uuid`, params);
  }

  async softDelete(serviceId: string, actorId: string, client: PoolClient): Promise<void> {
    await client.query(
      `UPDATE services
       SET deleted_at = now(),
           deleted_by = $2::uuid,
           is_active = false,
           updated_at = now(),
           updated_by = $2::uuid
       WHERE id = $1::uuid`,
      [serviceId, actorId],
    );
  }

  async restore(serviceId: string, actorId: string, client: PoolClient): Promise<void> {
    await client.query(
      `UPDATE services
       SET deleted_at = NULL,
           deleted_by = NULL,
           is_active = true,
           updated_at = now(),
           updated_by = $2::uuid
       WHERE id = $1::uuid`,
      [serviceId, actorId],
    );
  }
}

export const servicesRepository = new ServicesRepository();
