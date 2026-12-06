import { pool } from '../../config/database';

export interface FoundationalPatient {
  id: string;
  patientCode: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  gender: string | null;
  dateOfBirth: string | null;
  primaryDoctorId: string;
  createdAt: string;
}

interface DbPatientRow {
  id: string;
  patient_code: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  gender: string | null;
  date_of_birth: Date | null;
  primary_doctor_id: string;
  created_at: Date;
}

function mapPatient(row: DbPatientRow): FoundationalPatient {
  return {
    id: row.id,
    patientCode: row.patient_code,
    fullName: row.full_name,
    phone: row.phone,
    email: row.email,
    gender: row.gender,
    dateOfBirth: row.date_of_birth ? row.date_of_birth.toISOString().slice(0, 10) : null,
    primaryDoctorId: row.primary_doctor_id,
    createdAt: row.created_at.toISOString(),
  };
}

export class PatientsRepository {
  async listScoped(doctorUserId: string | null): Promise<FoundationalPatient[]> {
    const params: unknown[] = [];
    let scopeClause = '';
    if (doctorUserId) {
      params.push(doctorUserId);
      scopeClause = `AND primary_doctor_id = $${params.length}::uuid`;
    }
    const { rows } = await pool.query<DbPatientRow>(
      `SELECT id, patient_code, full_name, phone, email, gender, date_of_birth, primary_doctor_id, created_at
       FROM patients
       WHERE deleted_at IS NULL ${scopeClause}
       ORDER BY created_at DESC
       LIMIT 50`,
      params,
    );
    return rows.map(mapPatient);
  }

  async findById(patientId: string): Promise<FoundationalPatient | null> {
    const { rows } = await pool.query<DbPatientRow>(
      `SELECT id, patient_code, full_name, phone, email, gender, date_of_birth, primary_doctor_id, created_at
       FROM patients
       WHERE id = $1::uuid AND deleted_at IS NULL
       LIMIT 1`,
      [patientId],
    );
    return rows[0] ? mapPatient(rows[0]) : null;
  }

  async countForDoctor(doctorUserId: string): Promise<number> {
    const { rows } = await pool.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total
       FROM patients
       WHERE primary_doctor_id = $1::uuid AND deleted_at IS NULL`,
      [doctorUserId],
    );
    return Number(rows[0]?.total ?? 0);
  }
}

export const patientsRepository = new PatientsRepository();
