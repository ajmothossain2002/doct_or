import { pool } from '../../config/database';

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
  patient_name: string;
  doctor_id: string;
  appointment_date: Date;
  start_time: string;
  end_time: string;
  status: string;
  reason: string | null;
}

function mapAppointment(row: DbAppointmentRow): FoundationalAppointment {
  return {
    id: row.id,
    patientId: row.patient_id,
    patientName: row.patient_name,
    doctorId: row.doctor_id,
    appointmentDate: row.appointment_date.toISOString().slice(0, 10),
    startTime: row.start_time,
    endTime: row.end_time,
    status: row.status,
    reason: row.reason,
  };
}

export class AppointmentsRepository {
  async listScoped(doctorUserId: string | null): Promise<FoundationalAppointment[]> {
    const params: unknown[] = [];
    let scopeClause = '';
    if (doctorUserId) {
      params.push(doctorUserId);
      scopeClause = `WHERE a.doctor_id = $${params.length}::uuid`;
    }
    const { rows } = await pool.query<DbAppointmentRow>(
      `SELECT a.id, a.patient_id, p.full_name AS patient_name, a.doctor_id,
              a.appointment_date, a.start_time::text, a.end_time::text, a.status, a.reason
       FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       ${scopeClause}
       ORDER BY a.appointment_date ASC, a.start_time ASC
       LIMIT 50`,
      params,
    );
    return rows.map(mapAppointment);
  }

  async findById(appointmentId: string): Promise<FoundationalAppointment | null> {
    const { rows } = await pool.query<DbAppointmentRow>(
      `SELECT a.id, a.patient_id, p.full_name AS patient_name, a.doctor_id,
              a.appointment_date, a.start_time::text, a.end_time::text, a.status, a.reason
       FROM appointments a
       JOIN patients p ON p.id = a.patient_id
       WHERE a.id = $1::uuid
       LIMIT 1`,
      [appointmentId],
    );
    return rows[0] ? mapAppointment(rows[0]) : null;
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
      pool.query<DbAppointmentRow>(
        `SELECT a.id, a.patient_id, p.full_name AS patient_name, a.doctor_id,
                a.appointment_date, a.start_time::text, a.end_time::text, a.status, a.reason
         FROM appointments a
         JOIN patients p ON p.id = a.patient_id
         WHERE a.doctor_id = $1::uuid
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
      upcomingAppointments: upcomingRes.rows.map(mapAppointment),
    };
  }
}

export const appointmentsRepository = new AppointmentsRepository();
