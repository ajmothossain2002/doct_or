import { pool } from '../../config/database';
import { sanitizeAuditSnapshot } from '../../shared/security/sanitize';
import { AuditEntryInput, AuditListFilter, AuditLogRow } from './audit.types';

export class AuditRepository {
  async insert(entry: AuditEntryInput): Promise<void> {
    const db = entry.client ?? pool;
    const oldVal = entry.oldValues !== undefined ? sanitizeAuditSnapshot(entry.oldValues) : null;
    const newVal = entry.newValues !== undefined ? sanitizeAuditSnapshot(entry.newValues) : null;

    await db.query(
      `INSERT INTO audit_logs (
        user_id, action, module, entity_type, entity_id,
        old_values, new_values, ip_address, user_agent
      ) VALUES ($1::uuid, $2, $3, $4, $5::uuid, $6::jsonb, $7::jsonb, $8::inet, $9)`,
      [
        entry.userId,
        entry.action,
        entry.module,
        entry.entityType,
        entry.entityId ?? null,
        oldVal !== null ? JSON.stringify(oldVal) : null,
        newVal !== null ? JSON.stringify(newVal) : null,
        entry.ipAddress ?? null,
        entry.userAgent ?? null,
      ],
    );
  }

  async list(filter: AuditListFilter): Promise<{ items: AuditLogRow[]; total: number }> {
    const where: string[] = [];
    const params: unknown[] = [];

    if (filter.module) {
      params.push(filter.module);
      where.push(`a.module = $${params.length}`);
    }
    if (filter.action) {
      params.push(filter.action);
      where.push(`a.action = $${params.length}`);
    }
    if (filter.entityType) {
      params.push(filter.entityType);
      where.push(`a.entity_type = $${params.length}`);
    }
    if (filter.entityId) {
      params.push(filter.entityId);
      where.push(`a.entity_id = $${params.length}::uuid`);
    }
    if (filter.userId) {
      params.push(filter.userId);
      where.push(`a.user_id = $${params.length}::uuid`);
    }
    if (filter.search) {
      params.push(`%${filter.search}%`);
      where.push(
        `(a.action ILIKE $${params.length} OR a.module ILIKE $${params.length} OR a.entity_type ILIKE $${params.length} OR COALESCE(u.full_name, '') ILIKE $${params.length} OR COALESCE(u.email, '') ILIKE $${params.length})`,
      );
    }
    if (filter.startDate) {
      params.push(filter.startDate);
      where.push(`a.created_at >= $${params.length}::timestamptz`);
    }
    if (filter.endDate) {
      const normalizedEnd =
        filter.endDate.length === 10 ? `${filter.endDate}T23:59:59.999Z` : filter.endDate;
      params.push(normalizedEnd);
      where.push(`a.created_at <= $${params.length}::timestamptz`);
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const offset = (filter.page - 1) * filter.limit;

    const [itemsRes, countRes] = await Promise.all([
      pool.query<AuditLogRow>(
        `SELECT a.id, a.user_id, u.full_name AS actor_name, u.email AS actor_email,
                a.action, a.module, a.entity_type, a.entity_id,
                a.old_values, a.new_values, host(a.ip_address) AS ip_address,
                a.user_agent, a.created_at
         FROM audit_logs a
         LEFT JOIN users u ON u.id = a.user_id
         ${whereSql}
         ORDER BY a.created_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, filter.limit, offset],
      ),
      pool.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total
         FROM audit_logs a
         LEFT JOIN users u ON u.id = a.user_id
         ${whereSql}`,
        params,
      ),
    ]);

    return {
      items: itemsRes.rows,
      total: Number(countRes.rows[0]?.total ?? 0),
    };
  }
}

export const auditRepository = new AuditRepository();
