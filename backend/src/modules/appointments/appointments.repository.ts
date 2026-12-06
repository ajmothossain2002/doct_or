import { PoolClient } from 'pg';
import { pool } from '../../config/database';
import {
  AppointmentListFilter,
  AppointmentRecord,
  AppointmentStatus,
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
  created_at: Date;
  updated_at: Date;
}

function mapAppointment(row: DbAppointmentRow): AppointmentRecord {
  return {
    id: row.id,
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
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

const APPOINTMENT_SELECT = `
  SELECT a.id, a.patient_id, p.patient_code, p.full_name AS patient_name, p.phone AS patient_phone,
         a.doctor_id, u.full_name AS doctor_name, dp.doctor_code,
         a.appointment_date, a.start_time::text, a.end_time::text,
         a.status, a.reason, a.notes, a.created_at, a.updated_at
  FROM appointments a
  JOIN patients p ON p.id = a.patient_id
  JOIN users u ON u.id = a.doctor_id
  LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
`;

export class AppointmentsRepository {
  async list(filter: AppointmentListFilter): Promise<AppointmentRecord[]> {
    const where: string[] = ['p.deleted_at IS NULL'];
    const params: unknown[] = [];

    const effectiveDoctorId = filter.scopedDoctorId ?? filter.doctorId;
    if (effectiveDoctorId) {
      params.push(effectiveDoctorId);
      where.push(`a.doctor_id = $${params.length}::uuid`);
    }
    if (filter.startDate) {
      params.push(filter.startDate);
      where.push(`a.appointment_date >= $${params.length}::date`);
    }
    if (filter.endDate) {
      params.push(filter.endDate);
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

    const whereSql = `WHERE ${where.join(' AND ')}`;
    const { rows } = await pool.query<DbAppointmentRow>(
      `${APPOINTMENT_SELECT}
       ${whereSql}
       ORDER BY a.appointment_date ASC, a.start_time ASC
       LIMIT 500`,
      params,
    );
    return rows.map(mapAppointment);
  }

  async findById(appointmentId: string, client?: PoolClient): Promise<AppointmentRecord | null> {
    const db = client ?? pool;
    const { rows } = await db.query<DbAppointmentRow>(
      `${APPOINTMENT_SELECT}
       WHERE a.id = $1::uuid
       LIMIT 1`,
      [appointmentId],
    );
    return rows[0] ? mapAppointment(rows[0]) : null;
  }

  async findPatientOwnership(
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

  async hasOverlappingSlot(
    params: {
      doctorId: string;
      appointmentDate: string;
      startTime: string;
      endTime: string;
      excludeAppointmentId?: string;
    },
    client: PoolClient,
  ): Promise<boolean> {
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

    const { rows } = await client.query<{ id: string }>(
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
        patient_id, doctor_id, appointment_date, start_time, end_time,
        status, reason, notes, created_by, updated_by
      ) VALUES ($1::uuid, $2::uuid, $3::date, $4::time, $5::time, $6, $7, $8, $9::uuid, $9::uuid)
      RETURNING id`,
      [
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
           updated_by = $10::uuid,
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
             WHERE status IN ('SCHEDULED', 'CONFIRMED') AND appointment_date >= CURRENT_DATE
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
           AND a.appointment_date >= CURRENT_DATE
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
