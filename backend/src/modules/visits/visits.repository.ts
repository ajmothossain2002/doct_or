import { PoolClient } from 'pg';
import { pool } from '../../config/database';
import { VisitListFilter, VisitRecord } from './visits.types';

interface DbVisitRow {
  id: string;
  visit_code: string;
  appointment_id: string;
  appointment_code: string;
  appointment_date: Date;
  start_time: string;
  end_time: string;
  patient_id: string;
  patient_code: string;
  patient_name: string;
  patient_phone: string | null;
  doctor_id: string;
  doctor_name: string;
  doctor_code: string | null;
  visited_at: Date;
  status: 'COMPLETED';
  summary: string | null;
  invoice_id: string | null;
  invoice_number: string | null;
  invoice_status: string | null;
  created_at: Date;
  updated_at: Date;
  created_by: string | null;
  updated_by: string | null;
}

const VISIT_SELECT = `
  SELECT v.id,
         v.visit_code,
         v.appointment_id,
         a.appointment_code,
         a.appointment_date,
         a.start_time::text,
         a.end_time::text,
         v.patient_id,
         p.patient_code,
         p.full_name AS patient_name,
         p.phone AS patient_phone,
         v.doctor_id,
         u.full_name AS doctor_name,
         dp.doctor_code,
         v.visited_at,
         v.status,
         v.summary,
         inv.id AS invoice_id,
         inv.invoice_number,
         inv.invoice_status,
         v.created_at,
         v.updated_at,
         v.created_by,
         v.updated_by
  FROM visits v
  JOIN appointments a ON a.id = v.appointment_id
  JOIN patients p ON p.id = v.patient_id
  JOIN users u ON u.id = v.doctor_id
  LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
  LEFT JOIN LATERAL (
    SELECT i.id, i.invoice_number, i.invoice_status
    FROM invoices i
    WHERE (i.visit_id = v.id OR (i.visit_id IS NULL AND i.appointment_id = v.appointment_id))
      AND i.invoice_status <> 'VOID'
      AND i.payment_status <> 'CANCELLED'
    ORDER BY i.created_at DESC
    LIMIT 1
  ) inv ON true
`;

function mapVisit(row: DbVisitRow, includeSummary: boolean): VisitRecord {
  return {
    id: row.id,
    visitCode: row.visit_code,
    appointmentId: row.appointment_id,
    appointmentCode: row.appointment_code,
    appointmentDate: row.appointment_date.toISOString().slice(0, 10),
    startTime: row.start_time.slice(0, 8),
    endTime: row.end_time.slice(0, 8),
    patientId: row.patient_id,
    patientCode: row.patient_code,
    patientName: row.patient_name,
    patientPhone: row.patient_phone,
    doctorId: row.doctor_id,
    doctorName: row.doctor_name,
    doctorCode: row.doctor_code,
    visitedAt: row.visited_at.toISOString(),
    status: row.status,
    summary: includeSummary ? row.summary : null,
    invoiceId: row.invoice_id,
    invoiceNumber: row.invoice_number,
    invoiceStatus: row.invoice_status,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    createdBy: row.created_by,
    updatedBy: row.updated_by,
  };
}

export class VisitsRepository {
  async generateNextVisitCode(client: PoolClient): Promise<string> {
    const { rows } = await client.query<{ code: string }>(
      `SELECT 'VIS-' || TO_CHAR(NOW() AT TIME ZONE 'Asia/Kolkata', 'YYYY') || '-' ||
              LPAD(nextval('visit_code_seq')::text, 6, '0') AS code`,
    );
    return rows[0]!.code;
  }

  async ensureVisitForCompletedAppointment(
    input: {
      appointmentId: string;
      patientId: string;
      doctorId: string;
      summary?: string | null;
      actorId: string;
    },
    client: PoolClient,
  ): Promise<{ visit: VisitRecord; created: boolean }> {
    const existingRes = await client.query<{ id: string }>(
      `SELECT id FROM visits WHERE appointment_id = $1::uuid LIMIT 1 FOR UPDATE`,
      [input.appointmentId],
    );

    if (existingRes.rows[0]) {
      const existing = await this.findById(existingRes.rows[0].id, true, client);
      return { visit: existing!, created: false };
    }

    const visitCode = await this.generateNextVisitCode(client);
    const insertRes = await client.query<{ id: string }>(
      `INSERT INTO visits (
         visit_code, appointment_id, patient_id, doctor_id,
         visited_at, status, summary, created_by, updated_by
       )
       VALUES ($1, $2::uuid, $3::uuid, $4::uuid, now(), 'COMPLETED', $5, $6::uuid, $6::uuid)
       ON CONFLICT (appointment_id) DO NOTHING
       RETURNING id`,
      [
        visitCode,
        input.appointmentId,
        input.patientId,
        input.doctorId,
        input.summary ?? null,
        input.actorId,
      ],
    );

    if (!insertRes.rows[0]) {
      const raced = await client.query<{ id: string }>(
        `SELECT id FROM visits WHERE appointment_id = $1::uuid LIMIT 1`,
        [input.appointmentId],
      );
      const visit = await this.findById(raced.rows[0]!.id, true, client);
      return { visit: visit!, created: false };
    }

    const createdVisit = await this.findById(insertRes.rows[0].id, true, client);
    return { visit: createdVisit!, created: true };
  }

  async list(
    filter: VisitListFilter,
    includeSummary: boolean,
  ): Promise<{ items: VisitRecord[]; total: number }> {
    const where: string[] = [];
    const params: unknown[] = [];

    const effectiveDoctorId = filter.scopedDoctorId ?? filter.doctorId;
    if (effectiveDoctorId) {
      params.push(effectiveDoctorId);
      where.push(`v.doctor_id = $${params.length}::uuid`);
    }
    if (filter.patientId) {
      params.push(filter.patientId);
      where.push(`v.patient_id = $${params.length}::uuid`);
    }
    if (filter.from) {
      params.push(filter.from);
      where.push(`(v.visited_at AT TIME ZONE 'Asia/Kolkata')::date >= $${params.length}::date`);
    }
    if (filter.to) {
      params.push(filter.to);
      where.push(`(v.visited_at AT TIME ZONE 'Asia/Kolkata')::date <= $${params.length}::date`);
    }
    if (filter.search) {
      params.push(`%${filter.search}%`);
      where.push(
        `(v.visit_code ILIKE $${params.length} OR a.appointment_code ILIKE $${params.length} OR p.full_name ILIKE $${params.length} OR p.patient_code ILIKE $${params.length})`,
      );
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const offset = (filter.page - 1) * filter.limit;

    const [itemsRes, countRes] = await Promise.all([
      pool.query<DbVisitRow>(
        `${VISIT_SELECT}
         ${whereSql}
         ORDER BY v.visited_at DESC, v.created_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, filter.limit, offset],
      ),
      pool.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total
         FROM visits v
         JOIN appointments a ON a.id = v.appointment_id
         JOIN patients p ON p.id = v.patient_id
         ${whereSql}`,
        params,
      ),
    ]);

    return {
      items: itemsRes.rows.map((r) => mapVisit(r, includeSummary)),
      total: Number(countRes.rows[0]?.total ?? 0),
    };
  }

  async findById(
    visitId: string,
    includeSummary: boolean,
    client?: PoolClient,
    forUpdate = false,
  ): Promise<VisitRecord | null> {
    const db = client ?? pool;
    const lockSql = forUpdate ? 'FOR UPDATE OF v' : '';
    const { rows } = await db.query<DbVisitRow>(
      `${VISIT_SELECT}
       WHERE v.id = $1::uuid
       LIMIT 1
       ${lockSql}`,
      [visitId],
    );
    return rows[0] ? mapVisit(rows[0], includeSummary) : null;
  }

  async findByAppointmentId(
    appointmentId: string,
    includeSummary: boolean,
    client?: PoolClient,
  ): Promise<VisitRecord | null> {
    const db = client ?? pool;
    const { rows } = await db.query<DbVisitRow>(
      `${VISIT_SELECT}
       WHERE v.appointment_id = $1::uuid
       LIMIT 1`,
      [appointmentId],
    );
    return rows[0] ? mapVisit(rows[0], includeSummary) : null;
  }

  async updateSummary(
    visitId: string,
    summary: string | null,
    actorId: string,
    client: PoolClient,
  ): Promise<void> {
    await client.query(
      `UPDATE visits
       SET summary = $2,
           updated_at = now(),
           updated_by = $3::uuid
       WHERE id = $1::uuid`,
      [visitId, summary, actorId],
    );
  }
}

export const visitsRepository = new VisitsRepository();
