import { PoolClient } from 'pg';
import { pool } from '../../config/database';
import { normalizePhoneValue } from '../patients/patients.validator';
import {
  AppointmentListFilter,
  AppointmentRecord,
  AppointmentSortBy,
  AppointmentStatus,
  CalendarEventsFilter,
  CalendarEventSummary,
} from './appointments.types';

export interface FoundationalAppointment {
  id: string;
  patientId: string;
  patientName: string;
  doctorId: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  status: string;
  reason: string | null;
}

interface DbAppointmentRow {
  id: string;
  appointment_code: string;
  patient_id: string;
  patient_code: string;
  patient_name: string;
  patient_phone: string | null;
  doctor_id: string;
  doctor_name: string;
  doctor_code: string | null;
  appointment_date: Date;
  start_time: string;
  end_time: string;
  status: AppointmentStatus;
  reason: string | null;
  notes: string | null;
  cancellation_reason: string | null;
  cancelled_at: Date | null;
  cancelled_by: string | null;
  cancelled_by_name: string | null;
  visit_id: string | null;
  visit_code: string | null;
  invoice_id: string | null;
  invoice_number: string | null;
  created_at: Date;
  updated_at: Date;
  created_by: string | null;
  created_by_name: string | null;
  updated_by: string | null;
  updated_by_name: string | null;
}

function mapAppointment(row: DbAppointmentRow): AppointmentRecord {
  return {
    id: row.id,
    appointmentCode: row.appointment_code,
    patientId: row.patient_id,
    patientCode: row.patient_code,
    patientName: row.patient_name,
    patientPhone: row.patient_phone,
    doctorId: row.doctor_id,
    doctorName: row.doctor_name,
    doctorCode: row.doctor_code,
    appointmentDate: row.appointment_date.toISOString().slice(0, 10),
    startTime: row.start_time,
    endTime: row.end_time,
    status: row.status,
    reason: row.reason,
    notes: row.notes,
    cancellationReason: row.cancellation_reason,
    cancelledAt: row.cancelled_at ? row.cancelled_at.toISOString() : null,
    cancelledBy: row.cancelled_by,
    cancelledByName: row.cancelled_by_name,
    visitId: row.visit_id,
    visitCode: row.visit_code,
    invoiceId: row.invoice_id,
    invoiceNumber: row.invoice_number,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    createdBy: row.created_by,
    createdByName: row.created_by_name,
    updatedBy: row.updated_by,
    updatedByName: row.updated_by_name,
  };
}

const APPOINTMENT_SELECT = `
  SELECT a.id, a.appointment_code, a.patient_id,
         p.patient_code, p.full_name AS patient_name, p.phone AS patient_phone,
         a.doctor_id, doc.full_name AS doctor_name, dp.doctor_code,
         a.appointment_date, a.start_time::text, a.end_time::text,
         a.status, a.reason, a.notes,
         a.cancellation_reason, a.cancelled_at, a.cancelled_by, cu.full_name AS cancelled_by_name,
         v.id AS visit_id, v.visit_code,
         inv.id AS invoice_id, inv.invoice_number,
         a.created_at, a.updated_at,
         a.created_by, cb.full_name AS created_by_name,
         a.updated_by, ub.full_name AS updated_by_name
  FROM appointments a
  JOIN patients p ON p.id = a.patient_id
  JOIN users doc ON doc.id = a.doctor_id
  LEFT JOIN doctor_profiles dp ON dp.user_id = doc.id
  LEFT JOIN visits v ON v.appointment_id = a.id
  LEFT JOIN LATERAL (
    SELECT i.id, i.invoice_number
    FROM invoices i
    WHERE (i.appointment_id = a.id OR (v.id IS NOT NULL AND i.visit_id = v.id))
      AND i.invoice_status <> 'VOID'
      AND i.payment_status <> 'CANCELLED'
    ORDER BY i.created_at DESC
    LIMIT 1
  ) inv ON true
  LEFT JOIN users cu ON cu.id = a.cancelled_by
  LEFT JOIN users cb ON cb.id = a.created_by
  LEFT JOIN users ub ON ub.id = a.updated_by
`;

const SORT_MAP: Record<AppointmentSortBy, string> = {
  appointment_date: 'a.appointment_date',
  created_at: 'a.created_at',
  status: 'a.status',
  appointment_code: 'a.appointment_code',
};

function buildWhereClauses(
  filter: {
    from?: string;
    to?: string;
    status?: AppointmentStatus;
    patientId?: string;
    doctorId?: string;
    search?: string;
    scopedDoctorId: string | null;
  },
): { whereSql: string; params: unknown[] } {
  const where: string[] = ['p.deleted_at IS NULL'];
  const params: unknown[] = [];

  const effectiveDoctorId = filter.scopedDoctorId ?? filter.doctorId;
  if (effectiveDoctorId) {
    params.push(effectiveDoctorId);
    where.push(`a.doctor_id = $${params.length}::uuid`);
  }
  if (filter.from) {
    params.push(filter.from);
    where.push(`a.appointment_date >= $${params.length}::date`);
  }
  if (filter.to) {
    params.push(filter.to);
    where.push(`a.appointment_date <= $${params.length}::date`);
  }
  if (filter.status) {
    params.push(filter.status);
    where.push(`a.status = $${params.length}`);
  }
  if (filter.patientId) {
    params.push(filter.patientId);
    where.push(`a.patient_id = $${params.length}::uuid`);
  }
  if (filter.search) {
    const searchLike = `%${filter.search}%`;
    const normalizedPhone = normalizePhoneValue(filter.search);
    params.push(searchLike);
    const textIdx = params.length;

    if (normalizedPhone.length >= 3) {
      params.push(`%${normalizedPhone}%`);
      const phoneIdx = params.length;
      where.push(
        `(a.appointment_code ILIKE $${textIdx}
          OR p.full_name ILIKE $${textIdx}
          OR p.patient_code ILIKE $${textIdx}
          OR COALESCE(p.phone, '') ILIKE $${textIdx}
          OR regexp_replace(COALESCE(p.phone, ''), '[^0-9+]', '', 'g') ILIKE $${phoneIdx})`,
      );
    } else {
      where.push(
        `(a.appointment_code ILIKE $${textIdx}
          OR p.full_name ILIKE $${textIdx}
          OR p.patient_code ILIKE $${textIdx}
          OR COALESCE(p.phone, '') ILIKE $${textIdx})`,
      );
    }
  }

  return { whereSql: `WHERE ${where.join(' AND ')}`, params };
}

export class AppointmentsRepository {
  async list(filter: AppointmentListFilter): Promise<{ items: AppointmentRecord[]; total: number }> {
    const { whereSql, params } = buildWhereClauses(filter);
    const sortDir = filter.sortOrder === 'desc' ? 'DESC' : 'ASC';
    const orderClause =
      filter.sortBy === 'appointment_date'
        ? `a.appointment_date ${sortDir}, a.start_time ${sortDir}, a.id ${sortDir}`
        : `${SORT_MAP[filter.sortBy] ?? 'a.appointment_date'} ${sortDir}, a.appointment_date ASC, a.start_time ASC, a.id ASC`;
    const offset = (filter.page - 1) * filter.limit;

    const [itemsRes, countRes] = await Promise.all([
      pool.query<DbAppointmentRow>(
        `${APPOINTMENT_SELECT}
         ${whereSql}
         ORDER BY ${orderClause}
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, filter.limit, offset],
      ),
      pool.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total
         FROM appointments a
         JOIN patients p ON p.id = a.patient_id
         ${whereSql}`,
        params,
      ),
    ]);

    return {
      items: itemsRes.rows.map(mapAppointment),
      total: Number(countRes.rows[0]?.total ?? 0),
    };
  }

  async listCalendarEvents(filter: CalendarEventsFilter): Promise<CalendarEventSummary[]> {
    const { whereSql, params } = buildWhereClauses(filter);
    const { rows } = await pool.query<{
      id: string;
      appointment_code: string;
      patient_id: string;
      patient_code: string;
      patient_name: string;
      doctor_id: string;
      doctor_name: string;
      appointment_date: Date;
      start_time: string;
      end_time: string;
      status: AppointmentStatus;
      reason: string | null;
    }>(
      `SELECT a.id, a.appointment_code, a.patient_id,
              p.patient_code, p.full_name AS patient_name,
              a.doctor_id, doc.full_name AS doctor_name,
              a.appointment_date, a.start_time::text, a.end_time::text,
              a.status, a.reason
       FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       JOIN users doc ON doc.id = a.doctor_id
       ${whereSql}
       ORDER BY a.appointment_date ASC, a.start_time ASC, a.id ASC
       LIMIT 500`,
      params,
    );

    return rows.map((row) => ({
      id: row.id,
      appointmentCode: row.appointment_code,
      patientId: row.patient_id,
      patientCode: row.patient_code,
      patientName: row.patient_name,
      doctorId: row.doctor_id,
      doctorName: row.doctor_name,
      appointmentDate: row.appointment_date.toISOString().slice(0, 10),
      startTime: row.start_time,
      endTime: row.end_time,
      status: row.status,
      reason: row.reason,
    }));
  }

  async findById(
    appointmentId: string,
    client?: PoolClient,
    forUpdate = false,
  ): Promise<AppointmentRecord | null> {
    const db = client ?? pool;
    const lockSql = forUpdate ? 'FOR UPDATE OF a' : '';
    const { rows } = await db.query<DbAppointmentRow>(
      `${APPOINTMENT_SELECT}
       WHERE a.id = $1::uuid
       LIMIT 1
       ${lockSql}`,
      [appointmentId],
    );
    return rows[0] ? mapAppointment(rows[0]) : null;
  }

  async findPatientForScheduling(
    patientId: string,
    client: PoolClient,
  ): Promise<{ id: string; primaryDoctorId: string } | null> {
    const { rows } = await client.query<{ id: string; primary_doctor_id: string }>(
      `SELECT id, primary_doctor_id
       FROM patients
       WHERE id = $1::uuid AND deleted_at IS NULL
       LIMIT 1`,
      [patientId],
    );
    return rows[0]
      ? { id: rows[0].id, primaryDoctorId: rows[0].primary_doctor_id }
      : null;
  }

  async verifyActiveDoctorUser(userId: string, client: PoolClient): Promise<boolean> {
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

  async generateNextAppointmentCode(client: PoolClient): Promise<string> {
    const istYear = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
    }).format(new Date());

    for (let attempt = 0; attempt < 25; attempt++) {
      const seqRes = await client.query<{ next_num: string }>(
        "SELECT nextval('appointment_code_seq')::text AS next_num",
      );
      const num = Number(seqRes.rows[0]!.next_num);
      const candidate = `APT-${istYear}-${String(num).padStart(6, '0')}`;
      const exists = await client.query<{ id: string }>(
        'SELECT id FROM appointments WHERE appointment_code = $1 LIMIT 1',
        [candidate],
      );
      if (exists.rows.length === 0) {
        return candidate;
      }
    }
    throw new Error('Failed to generate unique appointment code');
  }

  async acquireScheduleLock(
    doctorId: string,
    appointmentDate: string,
    client: PoolClient,
  ): Promise<void> {
    await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [
      `appt:${doctorId}:${appointmentDate}`,
    ]);
  }

  async hasOverlappingSlot(
    params: {
      doctorId: string;
      appointmentDate: string;
      startTime: string;
      endTime: string;
      excludeAppointmentId?: string;
    },
    client?: PoolClient,
  ): Promise<boolean> {
    const db = client ?? pool;
    const queryParams: unknown[] = [
      params.doctorId,
      params.appointmentDate,
      params.startTime,
      params.endTime,
    ];
    let excludeClause = '';
    if (params.excludeAppointmentId) {
      queryParams.push(params.excludeAppointmentId);
      excludeClause = `AND id <> $${queryParams.length}::uuid`;
    }

    const { rows } = await db.query<{ id: string }>(
      `SELECT id
       FROM appointments
       WHERE doctor_id = $1::uuid
         AND appointment_date = $2::date
         AND status NOT IN ('CANCELLED', 'NO_SHOW')
         AND start_time < $4::time
         AND end_time > $3::time
         ${excludeClause}
       LIMIT 1`,
      queryParams,
    );
    return rows.length > 0;
  }

  async create(
    input: {
      appointmentCode: string;
      patientId: string;
      doctorId: string;
      appointmentDate: string;
      startTime: string;
      endTime: string;
      status: 'SCHEDULED' | 'CONFIRMED';
      reason: string | null;
      notes: string | null;
      actorId: string;
    },
    client: PoolClient,
  ): Promise<string> {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO appointments (
        appointment_code, patient_id, doctor_id, appointment_date, start_time, end_time,
        status, reason, notes, created_by, updated_by
      ) VALUES ($1, $2::uuid, $3::uuid, $4::date, $5::time, $6::time, $7, $8, $9, $10::uuid, $10::uuid)
      RETURNING id`,
      [
        input.appointmentCode,
        input.patientId,
        input.doctorId,
        input.appointmentDate,
        input.startTime,
        input.endTime,
        input.status,
        input.reason,
        input.notes,
        input.actorId,
      ],
    );
    return rows[0]!.id;
  }

  async update(
    appointmentId: string,
    input: {
      appointmentDate?: string;
      startTime?: string;
      endTime?: string;
      status?: AppointmentStatus;
      reason?: string | null;
      notes?: string | null;
      cancellationReason?: string | null;
      markCancelled?: boolean;
      doctorId?: string;
      actorId: string;
    },
    client: PoolClient,
  ): Promise<void> {
    await client.query(
      `UPDATE appointments
       SET appointment_date = COALESCE($2::date, appointment_date),
           start_time = COALESCE($3::time, start_time),
           end_time = COALESCE($4::time, end_time),
           status = COALESCE($5, status),
           reason = CASE WHEN $6::boolean THEN $7 ELSE reason END,
           notes = CASE WHEN $8::boolean THEN $9 ELSE notes END,
           cancellation_reason = CASE WHEN $10::boolean THEN $11 ELSE cancellation_reason END,
           cancelled_at = CASE WHEN $10::boolean THEN now() ELSE cancelled_at END,
           cancelled_by = CASE WHEN $10::boolean THEN $13::uuid ELSE cancelled_by END,
           doctor_id = COALESCE($12::uuid, doctor_id),
           updated_by = $13::uuid,
           updated_at = now()
       WHERE id = $1::uuid`,
      [
        appointmentId,
        input.appointmentDate ?? null,
        input.startTime ?? null,
        input.endTime ?? null,
        input.status ?? null,
        input.reason !== undefined,
        input.reason ?? null,
        input.notes !== undefined,
        input.notes ?? null,
        Boolean(input.markCancelled),
        input.cancellationReason ?? null,
        input.doctorId ?? null,
        input.actorId,
      ],
    );
  }

  async getDoctorStats(doctorUserId: string): Promise<{
    upcomingCount: number;
    completedCount: number;
    upcomingAppointments: FoundationalAppointment[];
  }> {
    const [countsRes, upcomingRes] = await Promise.all([
      pool.query<{ upcoming_count: string; completed_count: string }>(
        `SELECT
           COUNT(*) FILTER (
             WHERE status IN ('SCHEDULED', 'CONFIRMED') AND appointment_date >= (now() AT TIME ZONE 'Asia/Kolkata')::date
           )::text AS upcoming_count,
           COUNT(*) FILTER (WHERE status = 'COMPLETED')::text AS completed_count
         FROM appointments
         WHERE doctor_id = $1::uuid`,
        [doctorUserId],
      ),
      pool.query<{
        id: string;
        patient_id: string;
        patient_name: string;
        doctor_id: string;
        appointment_date: Date;
        start_time: string;
        end_time: string;
        status: string;
        reason: string | null;
      }>(
        `SELECT a.id, a.patient_id, p.full_name AS patient_name, a.doctor_id,
                a.appointment_date, a.start_time::text, a.end_time::text, a.status, a.reason
         FROM appointments a
         JOIN patients p ON p.id = a.patient_id
         WHERE a.doctor_id = $1::uuid
           AND p.deleted_at IS NULL
           AND a.status IN ('SCHEDULED', 'CONFIRMED')
           AND a.appointment_date >= (now() AT TIME ZONE 'Asia/Kolkata')::date
         ORDER BY a.appointment_date ASC, a.start_time ASC
         LIMIT 5`,
        [doctorUserId],
      ),
    ]);

    return {
      upcomingCount: Number(countsRes.rows[0]?.upcoming_count ?? 0),
      completedCount: Number(countsRes.rows[0]?.completed_count ?? 0),
      upcomingAppointments: upcomingRes.rows.map((row) => ({
        id: row.id,
        patientId: row.patient_id,
        patientName: row.patient_name,
        doctorId: row.doctor_id,
        appointmentDate: row.appointment_date.toISOString().slice(0, 10),
        startTime: row.start_time,
        endTime: row.end_time,
        status: row.status,
        reason: row.reason,
      })),
    };
  }
}

export const appointmentsRepository = new AppointmentsRepository();
