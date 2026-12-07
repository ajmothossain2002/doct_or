import { PoolClient } from 'pg';
import { pool } from '../../config/database';
import {
  PatientDetail,
  PatientListFilter,
  PatientRecord,
  PatientSortBy,
  PatientVisitSummary,
} from './patients.types';
import { normalizePhoneValue } from './patients.validator';

interface DbPatientRow {
  id: string;
  patient_code: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  gender: string | null;
  date_of_birth: Date | null;
  address: string | null;
  address_line: string | null;
  city: string | null;
  state: string | null;
  postal_code: string | null;
  country: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  primary_doctor_id: string;
  primary_doctor_name: string;
  primary_doctor_code: string | null;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
  created_by: string | null;
  created_by_name: string | null;
  updated_by: string | null;
  updated_by_name: string | null;
  deleted_at: Date | null;
  deleted_by: string | null;
  deleted_by_name: string | null;
}

function mapPatient(row: DbPatientRow): PatientRecord {
  const effectiveAddressLine = row.address_line ?? row.address;
  return {
    id: row.id,
    patientCode: row.patient_code,
    fullName: row.full_name,
    phone: row.phone,
    email: row.email,
    gender: row.gender,
    dateOfBirth: row.date_of_birth ? row.date_of_birth.toISOString().slice(0, 10) : null,
    address: effectiveAddressLine,
    addressLine: effectiveAddressLine,
    city: row.city,
    state: row.state,
    postalCode: row.postal_code,
    country: row.country,
    emergencyContactName: row.emergency_contact_name,
    emergencyContactPhone: row.emergency_contact_phone,
    primaryDoctorId: row.primary_doctor_id,
    primaryDoctorName: row.primary_doctor_name,
    primaryDoctorCode: row.primary_doctor_code,
    notes: row.notes,
    isArchived: row.deleted_at !== null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    createdBy: row.created_by,
    createdByName: row.created_by_name,
    updatedBy: row.updated_by,
    updatedByName: row.updated_by_name,
    deletedAt: row.deleted_at ? row.deleted_at.toISOString() : null,
    deletedBy: row.deleted_by,
    deletedByName: row.deleted_by_name,
  };
}

const PATIENT_SELECT = `
  SELECT p.id, p.patient_code, p.full_name, p.phone, p.email, p.gender,
         p.date_of_birth, p.address, p.address_line, p.city, p.state, p.postal_code, p.country,
         p.emergency_contact_name, p.emergency_contact_phone,
         p.primary_doctor_id,
         doc.full_name AS primary_doctor_name,
         dp.doctor_code AS primary_doctor_code,
         p.notes, p.created_at, p.updated_at,
         p.created_by, cb.full_name AS created_by_name,
         p.updated_by, ub.full_name AS updated_by_name,
         p.deleted_at, p.deleted_by, db_u.full_name AS deleted_by_name
  FROM patients p
  JOIN users doc ON doc.id = p.primary_doctor_id
  LEFT JOIN doctor_profiles dp ON dp.user_id = doc.id
  LEFT JOIN users cb ON cb.id = p.created_by
  LEFT JOIN users ub ON ub.id = p.updated_by
  LEFT JOIN users db_u ON db_u.id = p.deleted_by
`;

const SORT_COLUMN_MAP: Record<PatientSortBy, string> = {
  created_at: 'p.created_at',
  updated_at: 'p.updated_at',
  full_name: 'LOWER(p.full_name)',
  patient_code: 'p.patient_code',
};

export class PatientsRepository {
  async list(filter: PatientListFilter): Promise<{ items: PatientRecord[]; total: number }> {
    const where: string[] = [];
    const params: unknown[] = [];

    if (filter.status === 'active') {
      where.push('p.deleted_at IS NULL');
    } else if (filter.status === 'archived') {
      where.push('p.deleted_at IS NOT NULL');
    }

    const effectiveDoctorId = filter.scopedDoctorId ?? filter.doctorId;
    if (effectiveDoctorId) {
      params.push(effectiveDoctorId);
      where.push(`p.primary_doctor_id = $${params.length}::uuid`);
    }

    if (filter.gender) {
      params.push(filter.gender);
      where.push(`LOWER(COALESCE(p.gender, '')) = LOWER($${params.length})`);
    }

    if (filter.createdFrom) {
      params.push(filter.createdFrom);
      where.push(`(p.created_at AT TIME ZONE 'Asia/Kolkata')::date >= $${params.length}::date`);
    }

    if (filter.createdTo) {
      params.push(filter.createdTo);
      where.push(`(p.created_at AT TIME ZONE 'Asia/Kolkata')::date <= $${params.length}::date`);
    }

    if (filter.search) {
      const searchLike = `%${filter.search}%`;
      const normalizedDigits = normalizePhoneValue(filter.search);
      params.push(searchLike);
      const textParamIdx = params.length;

      if (normalizedDigits.length >= 3) {
        params.push(`%${normalizedDigits}%`);
        const phoneParamIdx = params.length;
        where.push(
          `(p.full_name ILIKE $${textParamIdx}
            OR p.patient_code ILIKE $${textParamIdx}
            OR COALESCE(p.phone, '') ILIKE $${textParamIdx}
            OR regexp_replace(COALESCE(p.phone, ''), '[^0-9+]', '', 'g') ILIKE $${phoneParamIdx}
            OR COALESCE(p.email, '') ILIKE $${textParamIdx})`,
        );
      } else {
        where.push(
          `(p.full_name ILIKE $${textParamIdx}
            OR p.patient_code ILIKE $${textParamIdx}
            OR COALESCE(p.phone, '') ILIKE $${textParamIdx}
            OR COALESCE(p.email, '') ILIKE $${textParamIdx})`,
        );
      }
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const sortCol = SORT_COLUMN_MAP[filter.sortBy] ?? 'p.updated_at';
    const sortDir = filter.sortOrder === 'asc' ? 'ASC' : 'DESC';
    const offset = (filter.page - 1) * filter.limit;

    const [itemsRes, countRes] = await Promise.all([
      pool.query<DbPatientRow>(
        `${PATIENT_SELECT}
         ${whereSql}
         ORDER BY ${sortCol} ${sortDir}, p.id ${sortDir}
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, filter.limit, offset],
      ),
      pool.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total FROM patients p ${whereSql}`,
        params,
      ),
    ]);

    return {
      items: itemsRes.rows.map(mapPatient),
      total: Number(countRes.rows[0]?.total ?? 0),
    };
  }

  async findById(
    patientId: string,
    options?: { includeArchived?: boolean; client?: PoolClient; forUpdate?: boolean },
  ): Promise<PatientRecord | null> {
    const db = options?.client ?? pool;
    const archivedClause = options?.includeArchived ? '' : 'AND p.deleted_at IS NULL';
    const lockSql = options?.forUpdate ? 'FOR UPDATE OF p' : '';

    const { rows } = await db.query<DbPatientRow>(
      `${PATIENT_SELECT}
       WHERE p.id = $1::uuid ${archivedClause}
       LIMIT 1
       ${lockSql}`,
      [patientId],
    );
    return rows[0] ? mapPatient(rows[0]) : null;
  }

  async findVisitHistory(patientId: string, client?: PoolClient): Promise<PatientVisitSummary[]> {
    const db = client ?? pool;
    const { rows } = await db.query<{
      id: string;
      appointment_date: Date;
      start_time: string;
      end_time: string;
      status: string;
      reason: string | null;
      notes: string | null;
      doctor_id: string;
      doctor_name: string;
    }>(
      `SELECT a.id, a.appointment_date, a.start_time::text, a.end_time::text,
              a.status, a.reason, a.notes, a.doctor_id, u.full_name AS doctor_name
       FROM appointments a
       JOIN users u ON u.id = a.doctor_id
       WHERE a.patient_id = $1::uuid
       ORDER BY a.appointment_date DESC, a.start_time DESC
       LIMIT 50`,
      [patientId],
    );

    return rows.map((row) => ({
      id: row.id,
      appointmentDate: row.appointment_date.toISOString().slice(0, 10),
      startTime: row.start_time,
      endTime: row.end_time,
      status: row.status,
      reason: row.reason,
      notes: row.notes,
      doctorId: row.doctor_id,
      doctorName: row.doctor_name,
    }));
  }

  async findDetailById(
    patientId: string,
    includeArchived = false,
  ): Promise<PatientDetail | null> {
    const patient = await this.findById(patientId, { includeArchived });
    if (!patient) return null;
    const visitHistory = await this.findVisitHistory(patientId);
    return { ...patient, visitHistory };
  }

  async verifyActiveDoctorUser(userId: string, client: PoolClient): Promise<{ id: string; fullName: string } | null> {
    const { rows } = await client.query<{ id: string; full_name: string }>(
      `SELECT u.id, u.full_name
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
    return rows[0] ? { id: rows[0].id, fullName: rows[0].full_name } : null;
  }

  async generateNextPatientCode(client: PoolClient): Promise<string> {
    const istYear = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
    }).format(new Date());

    for (let attempt = 0; attempt < 25; attempt++) {
      const seqRes = await client.query<{ next_num: string }>(
        "SELECT nextval('patient_code_seq')::text AS next_num",
      );
      const num = Number(seqRes.rows[0]!.next_num);
      const candidate = `PAT-${istYear}-${String(num).padStart(6, '0')}`;
      const exists = await client.query<{ id: string }>(
        'SELECT id FROM patients WHERE LOWER(patient_code) = LOWER($1) LIMIT 1',
        [candidate],
      );
      if (exists.rows.length === 0) {
        return candidate;
      }
    }
    throw new Error('Failed to generate unique patient code');
  }

  async create(
    input: {
      patientCode: string;
      fullName: string;
      phone: string | null;
      email: string | null;
      gender: string | null;
      dateOfBirth: string | null;
      addressLine: string | null;
      city: string | null;
      state: string | null;
      postalCode: string | null;
      country: string | null;
      emergencyContactName: string | null;
      emergencyContactPhone: string | null;
      notes: string | null;
      primaryDoctorId: string;
      actorId: string;
    },
    client: PoolClient,
  ): Promise<string> {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO patients (
        patient_code, full_name, phone, email, gender, date_of_birth,
        address, address_line, city, state, postal_code, country,
        emergency_contact_name, emergency_contact_phone,
        primary_doctor_id, notes, created_by, updated_by
      ) VALUES (
        $1, $2, $3, $4, $5, $6::date,
        $7, $7, $8, $9, $10, $11,
        $12, $13,
        $14::uuid, $15, $16::uuid, $16::uuid
      )
      RETURNING id`,
      [
        input.patientCode,
        input.fullName,
        input.phone,
        input.email,
        input.gender,
        input.dateOfBirth,
        input.addressLine,
        input.city,
        input.state,
        input.postalCode,
        input.country ?? 'India',
        input.emergencyContactName,
        input.emergencyContactPhone,
        input.primaryDoctorId,
        input.notes,
        input.actorId,
      ],
    );
    return rows[0]!.id;
  }

  async update(
    patientId: string,
    input: {
      fullName?: string;
      phone?: string | null;
      email?: string | null;
      gender?: string | null;
      dateOfBirth?: string | null;
      addressLine?: string | null;
      city?: string | null;
      state?: string | null;
      postalCode?: string | null;
      country?: string | null;
      emergencyContactName?: string | null;
      emergencyContactPhone?: string | null;
      notes?: string | null;
      actorId: string;
    },
    client: PoolClient,
  ): Promise<void> {
    await client.query(
      `UPDATE patients
       SET full_name = COALESCE($2, full_name),
           phone = CASE WHEN $3::boolean THEN $4 ELSE phone END,
           email = CASE WHEN $5::boolean THEN $6 ELSE email END,
           gender = CASE WHEN $7::boolean THEN $8 ELSE gender END,
           date_of_birth = CASE WHEN $9::boolean THEN $10::date ELSE date_of_birth END,
           address = CASE WHEN $11::boolean THEN $12 ELSE address END,
           address_line = CASE WHEN $11::boolean THEN $12 ELSE address_line END,
           city = CASE WHEN $13::boolean THEN $14 ELSE city END,
           state = CASE WHEN $15::boolean THEN $16 ELSE state END,
           postal_code = CASE WHEN $17::boolean THEN $18 ELSE postal_code END,
           country = CASE WHEN $19::boolean THEN $20 ELSE country END,
           emergency_contact_name = CASE WHEN $21::boolean THEN $22 ELSE emergency_contact_name END,
           emergency_contact_phone = CASE WHEN $23::boolean THEN $24 ELSE emergency_contact_phone END,
           notes = CASE WHEN $25::boolean THEN $26 ELSE notes END,
           updated_by = $27::uuid,
           updated_at = now()
       WHERE id = $1::uuid AND deleted_at IS NULL`,
      [
        patientId,
        input.fullName ?? null,
        input.phone !== undefined,
        input.phone ?? null,
        input.email !== undefined,
        input.email ?? null,
        input.gender !== undefined,
        input.gender ?? null,
        input.dateOfBirth !== undefined,
        input.dateOfBirth ?? null,
        input.addressLine !== undefined,
        input.addressLine ?? null,
        input.city !== undefined,
        input.city ?? null,
        input.state !== undefined,
        input.state ?? null,
        input.postalCode !== undefined,
        input.postalCode ?? null,
        input.country !== undefined,
        input.country ?? null,
        input.emergencyContactName !== undefined,
        input.emergencyContactName ?? null,
        input.emergencyContactPhone !== undefined,
        input.emergencyContactPhone ?? null,
        input.notes !== undefined,
        input.notes ?? null,
        input.actorId,
      ],
    );
  }

  async reassignDoctor(
    patientId: string,
    doctorId: string,
    actorId: string,
    client: PoolClient,
  ): Promise<void> {
    await client.query(
      `UPDATE patients
       SET primary_doctor_id = $2::uuid,
           updated_by = $3::uuid,
           updated_at = now()
       WHERE id = $1::uuid`,
      [patientId, doctorId, actorId],
    );
  }

  async archive(patientId: string, actorId: string, client: PoolClient): Promise<void> {
    await client.query(
      `UPDATE patients
       SET deleted_at = now(), deleted_by = $2::uuid, updated_at = now(), updated_by = $2::uuid
       WHERE id = $1::uuid AND deleted_at IS NULL`,
      [patientId, actorId],
    );
  }

  async restore(patientId: string, actorId: string, client: PoolClient): Promise<void> {
    await client.query(
      `UPDATE patients
       SET deleted_at = NULL, deleted_by = NULL, updated_at = now(), updated_by = $2::uuid
       WHERE id = $1::uuid AND deleted_at IS NOT NULL`,
      [patientId, actorId],
    );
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
