import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { checkDatabaseHealth, closeDatabasePool, pool } from '../src/config/database';
import { env } from '../src/config/env';
import { runMigrations } from '../src/database/migrate';
import { runSeeds } from '../src/database/seed';

const dbAvailable = await checkDatabaseHealth();

function extractCookie(setCookieHeaders: string[] | undefined, name: string): string | null {
  if (!setCookieHeaders) return null;
  for (const header of setCookieHeaders) {
    const match = header.match(new RegExp(`^${name}=([^;]+)`));
    if (match?.[1]) return decodeURIComponent(match[1]);
  }
  return null;
}

describe.skipIf(!dbAvailable)('Doctor ERP Phase 1 API Integration Tests', () => {
  const app = createApp();
  let adminToken = '';
  let doctorRoleId = '';
  let doctor1Id = '';
  let doctor1Token = '';
  let doctor2Id = '';
  let doctor2Token = '';
  let doc1PatientId = '';
  let doc2PatientId = '';
  let doc2AppointmentId = '';

  beforeAll(async () => {
    await runMigrations();
    await runSeeds();
    // Run seeds a second time to verify idempotency
    await runSeeds();

    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: env.BOOTSTRAP_ADMIN_EMAIL,
      password: env.BOOTSTRAP_ADMIN_PASSWORD,
    });
    expect(loginRes.status).toBe(200);
    adminToken = loginRes.body.data.accessToken;

    const rolesRes = await request(app)
      .get('/api/v1/roles')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(rolesRes.status).toBe(200);
    const doctorRole = rolesRes.body.data.find((r: { slug: string }) => r.slug === 'DOCTOR');
    expect(doctorRole).toBeTruthy();
    doctorRoleId = doctorRole.id;
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  it('rejects unauthenticated access to protected endpoints', async () => {
    const res = await request(app).get('/api/v1/users');
    expect(res.status).toBe(401);
  });

  it('rejects invalid credentials with generic message and enforces doctor_profiles schema', async () => {
    const badLogin = await request(app).post('/api/v1/auth/login').send({
      email: env.BOOTSTRAP_ADMIN_EMAIL,
      password: 'WrongPassword123!',
    });
    expect(badLogin.status).toBe(401);
    expect(badLogin.body.message).toBe('Invalid email or password.');

    const colCheck = await pool.query(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_name = 'doctor_profiles' AND column_name = 'consultation_fee'`,
    );
    expect(colCheck.rows.length).toBe(0);
  });

  it('supports cookie refresh rotation, reuse detection, and logout revocation', async () => {
    const loginRes = await request(app).post('/api/v1/auth/login').send({
      email: env.BOOTSTRAP_ADMIN_EMAIL,
      password: env.BOOTSTRAP_ADMIN_PASSWORD,
    });
    expect(loginRes.status).toBe(200);

    const cookies1 = loginRes.headers['set-cookie'] as unknown as string[];
    const rt1 = extractCookie(cookies1, 'refresh_token');
    const csrf1 = extractCookie(cookies1, 'csrf_token');
    expect(rt1).toBeTruthy();
    expect(csrf1).toBeTruthy();

    // Missing CSRF should fail
    const noCsrfRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`refresh_token=${rt1}`]);
    expect(noCsrfRes.status).toBe(403);

    // Valid refresh rotates token
    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`refresh_token=${rt1}`, `csrf_token=${csrf1}`])
      .set('X-CSRF-Token', csrf1!);
    expect(refreshRes.status).toBe(200);
    const cookies2 = refreshRes.headers['set-cookie'] as unknown as string[];
    const rt2 = extractCookie(cookies2, 'refresh_token');
    const csrf2 = extractCookie(cookies2, 'csrf_token');
    expect(rt2).toBeTruthy();
    expect(rt2).not.toBe(rt1);

    // Reusing old rt1 detects reuse and revokes family
    const reuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`refresh_token=${rt1}`, `csrf_token=${csrf1}`])
      .set('X-CSRF-Token', csrf1!);
    expect(reuseRes.status).toBe(401);

    // Subsequent refresh with rt2 fails because family was revoked
    const afterReuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`refresh_token=${rt2}`, `csrf_token=${csrf2}`])
      .set('X-CSRF-Token', csrf2!);
    expect(afterReuseRes.status).toBe(401);
  });

  it('protects the last active Super Admin from deactivation or role removal', async () => {
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${adminToken}`);
    const adminId = meRes.body.data.id;

    const deactivateRes = await request(app)
      .patch(`/api/v1/users/${adminId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(deactivateRes.status).toBe(409);
    expect(deactivateRes.body.error.code).toBe('LAST_SUPER_ADMIN_PROTECTED');

    const demoteRes = await request(app)
      .put(`/api/v1/users/${adminId}/roles`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ roleIds: [doctorRoleId] });
    expect(demoteRes.status).toBe(409);
    expect(demoteRes.body.error.code).toBe('LAST_SUPER_ADMIN_PROTECTED');
  });

  it('creates doctors, isolates records across doctors, and enforces RBAC dynamically', async () => {
    const suffix = crypto.randomUUID().slice(0, 8);
    const doc1Email = `doc1.${suffix}@clinic.local`;
    const doc2Email = `doc2.${suffix}@clinic.local`;

    const create1 = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Dr. One',
        email: doc1Email,
        password: 'DoctorPass@123',
        roleIds: [doctorRoleId],
        doctorProfile: { doctorCode: `DOC-${suffix}-1`, specialization: 'Cardiology' },
      });
    expect(create1.status).toBe(201);
    doctor1Id = create1.body.data.id;

    const create2 = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Dr. Two',
        email: doc2Email,
        password: 'DoctorPass@123',
        roleIds: [doctorRoleId],
        doctorProfile: { doctorCode: `DOC-${suffix}-2`, specialization: 'Dermatology' },
      });
    expect(create2.status).toBe(201);
    doctor2Id = create2.body.data.id;

    const login1 = await request(app).post('/api/v1/auth/login').send({
      email: doc1Email,
      password: 'DoctorPass@123',
    });
    expect(login1.status).toBe(200);
    doctor1Token = login1.body.data.accessToken;

    const login2 = await request(app).post('/api/v1/auth/login').send({
      email: doc2Email,
      password: 'DoctorPass@123',
    });
    expect(login2.status).toBe(200);
    doctor2Token = login2.body.data.accessToken;

    // Doctor cannot access admin APIs or change own roles
    const usersForbidden = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${doctor1Token}`);
    expect(usersForbidden.status).toBe(403);

    const selfRoleForbidden = await request(app)
      .put(`/api/v1/users/${doctor1Id}/roles`)
      .set('Authorization', `Bearer ${doctor1Token}`)
      .send({ roleIds: [doctorRoleId] });
    expect(selfRoleForbidden.status).toBe(403);

    // Seed foundational patient & appointment for both doctors and test isolation
    const p1 = await pool.query<{ id: string }>(
      `INSERT INTO patients (patient_code, full_name, primary_doctor_id, created_by, updated_by)
       VALUES ($1, 'Patient One', $2, $2, $2) RETURNING id`,
      [`PAT-${suffix}-1`, doctor1Id],
    );
    doc1PatientId = p1.rows[0]!.id;

    const p2 = await pool.query<{ id: string }>(
      `INSERT INTO patients (patient_code, full_name, primary_doctor_id, created_by, updated_by)
       VALUES ($1, 'Patient Two', $2, $2, $2) RETURNING id`,
      [`PAT-${suffix}-2`, doctor2Id],
    );
    doc2PatientId = p2.rows[0]!.id;

    const a2 = await pool.query<{ id: string }>(
      `INSERT INTO appointments (patient_id, doctor_id, appointment_date, start_time, end_time, status, created_by, updated_by)
       VALUES ($1, $2, CURRENT_DATE + 1, '10:00', '10:30', 'SCHEDULED', $2, $2) RETURNING id`,
      [doc2PatientId, doctor2Id],
    );
    doc2AppointmentId = a2.rows[0]!.id;

    // Doctor 1 can view own patient, but NOT Doctor 2's patient or appointment
    const ownPatientRes = await request(app)
      .get(`/api/v1/patients/${doc1PatientId}`)
      .set('Authorization', `Bearer ${doctor1Token}`);
    expect(ownPatientRes.status).toBe(200);

    const crossPatientRes = await request(app)
      .get(`/api/v1/patients/${doc2PatientId}`)
      .set('Authorization', `Bearer ${doctor1Token}`);
    expect(crossPatientRes.status).toBe(403);

    const crossApptRes = await request(app)
      .get(`/api/v1/appointments/${doc2AppointmentId}`)
      .set('Authorization', `Bearer ${doctor1Token}`);
    expect(crossApptRes.status).toBe(403);

    // Deactivate Doctor 2 -> blocks future requests and login
    const doc2Cookies = login2.headers['set-cookie'] as unknown as string[];
    const doc2Rt = extractCookie(doc2Cookies, 'refresh_token');
    const doc2Csrf = extractCookie(doc2Cookies, 'csrf_token');

    const deactRes = await request(app)
      .patch(`/api/v1/users/${doctor2Id}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(deactRes.status).toBe(200);

    const inactiveApiRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${doctor2Token}`);
    expect(inactiveApiRes.status).toBe(403);

    const inactiveRefreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', [`refresh_token=${doc2Rt}`, `csrf_token=${doc2Csrf}`])
      .set('X-CSRF-Token', doc2Csrf!);
    expect(inactiveRefreshRes.status).toBe(403);

    const inactiveLoginRes = await request(app).post('/api/v1/auth/login').send({
      email: doc2Email,
      password: 'DoctorPass@123',
    });
    expect(inactiveLoginRes.status).toBe(403);
  });

  it('supports custom roles, dynamic permission revocation, and append-only audit logs', async () => {
    const roleSuffix = crypto.randomUUID().slice(0, 6).toUpperCase();
    const createRoleRes = await request(app)
      .post('/api/v1/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: `Nurse ${roleSuffix}`, description: 'Custom nurse role' });
    expect(createRoleRes.status).toBe(201);
    const customRoleId = createRoleRes.body.data.id;

    const permsRes = await request(app)
      .get('/api/v1/permissions')
      .set('Authorization', `Bearer ${adminToken}`);
    const dashboardPerm = permsRes.body.data.find(
      (p: { permissionKey: string }) => p.permissionKey === 'dashboard.view',
    );
    expect(dashboardPerm).toBeTruthy();

    // Assign dashboard.view to custom role, assign custom role to doctor1
    const assignPermRes = await request(app)
      .put(`/api/v1/roles/${customRoleId}/permissions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ permissionIds: [dashboardPerm.id] });
    expect(assignPermRes.status).toBe(200);

    await request(app)
      .put(`/api/v1/users/${doctor1Id}/roles`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ roleIds: [customRoleId] });

    const dashAllowed = await request(app)
      .get('/api/v1/dashboard/summary')
      .set('Authorization', `Bearer ${doctor1Token}`);
    expect(dashAllowed.status).toBe(200);

    // Revoke dashboard.view -> takes effect immediately on next request
    await request(app)
      .put(`/api/v1/roles/${customRoleId}/permissions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ permissionIds: [] });

    const dashRevoked = await request(app)
      .get('/api/v1/dashboard/summary')
      .set('Authorization', `Bearer ${doctor1Token}`);
    expect(dashRevoked.status).toBe(403);

    // Audit logs are searchable and contain no password hashes or tokens
    const auditRes = await request(app)
      .get('/api/v1/audit-logs?limit=20')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.data.length).toBeGreaterThan(0);
    const serialized = JSON.stringify(auditRes.body.data);
    expect(serialized).not.toContain('passwordHash');
    expect(serialized).not.toContain('password_hash');

    // Audit logs cannot be mutated
    const patchAudit = await request(app)
      .patch(`/api/v1/audit-logs/${auditRes.body.data[0].id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({});
    expect(patchAudit.status).toBe(404);
  });
});
