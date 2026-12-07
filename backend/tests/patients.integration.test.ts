import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { checkDatabaseHealth, closeDatabasePool, pool } from '../src/config/database';
import { env } from '../src/config/env';
import { runMigrations } from '../src/database/migrate';
import { runSeeds } from '../src/database/seed';

const dbAvailable = await checkDatabaseHealth();

describe.skipIf(!dbAvailable)('Phase 2 PRD: Patient Management Integration Tests', () => {
  const app = createApp();
  let adminId = '';
  let adminToken = '';
  let doctorRoleId = '';
  let docAId = '';
  let docAToken = '';
  let docBId = '';
  let docBToken = '';

  beforeAll(async () => {
    await runMigrations();
    await runSeeds();

    const adminLogin = await request(app).post('/api/v1/auth/login').send({
      email: env.BOOTSTRAP_ADMIN_EMAIL,
      password: env.BOOTSTRAP_ADMIN_PASSWORD,
    });
    expect(adminLogin.status).toBe(200);
    adminToken = adminLogin.body.data.accessToken;
    adminId = adminLogin.body.data.user.id;

    const rolesRes = await request(app)
      .get('/api/v1/roles')
      .set('Authorization', `Bearer ${adminToken}`);
    const docRole = rolesRes.body.data.find((r: { slug: string }) => r.slug === 'DOCTOR');
    doctorRoleId = docRole.id;

    const suffix = crypto.randomUUID().slice(0, 8);
    const emailA = `p2doca.${suffix}@clinic.local`;
    const emailB = `p2docb.${suffix}@clinic.local`;

    const resA = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Dr. Phase2 Alpha',
        email: emailA,
        password: 'DoctorPass@123',
        roleIds: [doctorRoleId],
        doctorProfile: { doctorCode: `DOC-P2A-${suffix}` },
      });
    expect(resA.status).toBe(201);
    docAId = resA.body.data.id;

    const resB = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Dr. Phase2 Beta',
        email: emailB,
        password: 'DoctorPass@123',
        roleIds: [doctorRoleId],
        doctorProfile: { doctorCode: `DOC-P2B-${suffix}` },
      });
    expect(resB.status).toBe(201);
    docBId = resB.body.data.id;

    docAToken = (
      await request(app).post('/api/v1/auth/login').send({
        email: emailA,
        password: 'DoctorPass@123',
      })
    ).body.data.accessToken;

    docBToken = (
      await request(app).post('/api/v1/auth/login').send({
        email: emailB,
        password: 'DoctorPass@123',
      })
    ).body.data.accessToken;
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  it('generates unique PAT-YYYY-XXXXXX codes concurrently, normalizes phones, and tracks changed-field audits', async () => {
    // Reject invalid phone format
    const invalidPhoneRes = await request(app)
      .post('/api/v1/patients')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({ fullName: 'Invalid Phone', phone: 'abc123' });
    expect(invalidPhoneRes.status).toBe(400);

    // Concurrent registrations generate distinct PAT-YYYY-XXXXXX codes & allow shared family phones
    const [reg1, reg2] = await Promise.all([
      request(app)
        .post('/api/v1/patients')
        .set('Authorization', `Bearer ${docAToken}`)
        .send({
          fullName: 'Rohan Kulkarni',
          phone: '+91 98200-11223',
          email: 'rohan@example.com',
          gender: 'Male',
          dateOfBirth: '1992-05-14',
          addressLine: '12 MG Road',
          city: 'Pune',
          state: 'Maharashtra',
          postalCode: '411001',
          country: 'India',
          emergencyContactName: 'Sneha Kulkarni',
          emergencyContactPhone: '+91 98200-44556',
          notes: 'Initial registration note',
        }),
      request(app)
        .post('/api/v1/patients')
        .set('Authorization', `Bearer ${docAToken}`)
        .send({
          fullName: 'Aarav Kulkarni',
          phone: '+91 98200 11223',
          gender: 'Male',
        }),
    ]);

    expect(reg1.status).toBe(201);
    expect(reg2.status).toBe(201);
    const p1 = reg1.body.data;
    const p2 = reg2.body.data;
    expect(p1.patientCode).toMatch(/^PAT-\d{4}-\d{6}$/);
    expect(p2.patientCode).toMatch(/^PAT-\d{4}-\d{6}$/);
    expect(p1.patientCode).not.toBe(p2.patientCode);
    expect(p1.phone).toBe('+919820011223');
    expect(p1.emergencyContactPhone).toBe('+919820044556');
    expect(p1.primaryDoctorId).toBe(docAId);

    // Search by normalized phone digits (without spaces/dashes) finds both family members
    const searchRes = await request(app)
      .get('/api/v1/patients?search=9820011223&sortBy=full_name&sortOrder=asc')
      .set('Authorization', `Bearer ${docAToken}`);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.length).toBeGreaterThanOrEqual(2);

    // Normal PATCH cannot alter primaryDoctorId
    const blockedReassignPatch = await request(app)
      .patch(`/api/v1/patients/${p1.id}`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({ primaryDoctorId: docBId });
    expect(blockedReassignPatch.status).toBe(400);

    // Update changed fields & verify changed-field audit diff
    const updateRes = await request(app)
      .patch(`/api/v1/patients/${p1.id}`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({ city: 'Mumbai', notes: 'Updated city' });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.city).toBe('Mumbai');

    // Doctor without patients.view_audit cannot access patient audit endpoint; Admin can
    const docAuditForbidden = await request(app)
      .get(`/api/v1/patients/${p1.id}/audit-logs`)
      .set('Authorization', `Bearer ${docAToken}`);
    expect(docAuditForbidden.status).toBe(403);

    const adminAuditRes = await request(app)
      .get(`/api/v1/patients/${p1.id}/audit-logs`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminAuditRes.status).toBe(200);
    const updateAudit = adminAuditRes.body.data.find(
      (a: { action: string }) => a.action === 'PATIENT_UPDATED',
    );
    expect(updateAudit).toBeTruthy();
    expect(updateAudit.new_values).toEqual({ city: 'Mumbai', notes: 'Updated city' });
    expect(updateAudit.old_values).toEqual({ city: 'Pune', notes: 'Initial registration note' });
  });

  it('enforces doctor ownership across list, detail, update, archive, restore, and reassign', async () => {
    const createB = await request(app)
      .post('/api/v1/patients')
      .set('Authorization', `Bearer ${docBToken}`)
      .send({ fullName: 'Meera Iyer' });
    expect(createB.status).toBe(201);
    const patientB = createB.body.data;

    // Doctor A cannot spoof owner on create
    const spoofCreate = await request(app)
      .post('/api/v1/patients')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({ fullName: 'Spoofed', primaryDoctorId: docBId });
    expect(spoofCreate.status).toBe(403);

    // Doctor A cannot filter by Doctor B or view archived without permission
    const crossFilter = await request(app)
      .get(`/api/v1/patients?doctorId=${docBId}`)
      .set('Authorization', `Bearer ${docAToken}`);
    expect(crossFilter.status).toBe(403);

    const archivedForbidden = await request(app)
      .get('/api/v1/patients?status=archived')
      .set('Authorization', `Bearer ${docAToken}`);
    expect(archivedForbidden.status).toBe(403);

    // Doctor A cannot view, edit, archive, or reassign Doctor B's patient
    expect(
      (await request(app).get(`/api/v1/patients/${patientB.id}`).set('Authorization', `Bearer ${docAToken}`)).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/patients/${patientB.id}`)
          .set('Authorization', `Bearer ${docAToken}`)
          .send({ fullName: 'Tamper' })
      ).status,
    ).toBe(403);
    expect(
      (await request(app).post(`/api/v1/patients/${patientB.id}/archive`).set('Authorization', `Bearer ${docAToken}`)).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/v1/patients/${patientB.id}/assign-doctor`)
          .set('Authorization', `Bearer ${docAToken}`)
          .send({ doctorId: docAId })
      ).status,
    ).toBe(403);
  });

  it('supports admin reassignment, archive/restore lifecycle, and date-range filtering', async () => {
    const createRes = await request(app)
      .post('/api/v1/patients')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Ananya Deshmukh',
        primaryDoctorId: docAId,
      });
    expect(createRes.status).toBe(201);
    const patientId = createRes.body.data.id;

    // Reject assigning to non-doctor user (Super Admin)
    const badAssign = await request(app)
      .post(`/api/v1/patients/${patientId}/assign-doctor`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ doctorId: adminId });
    expect(badAssign.status).toBe(400);

    // Reassign from Doctor A -> Doctor B
    const reassignRes = await request(app)
      .post(`/api/v1/patients/${patientId}/assign-doctor`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ doctorId: docBId });
    expect(reassignRes.status).toBe(200);
    expect(reassignRes.body.data.primaryDoctorId).toBe(docBId);

    // Former doctor (Doc A) loses access; new doctor (Doc B) gains access
    expect(
      (await request(app).get(`/api/v1/patients/${patientId}`).set('Authorization', `Bearer ${docAToken}`)).status,
    ).toBe(403);
    expect(
      (await request(app).get(`/api/v1/patients/${patientId}`).set('Authorization', `Bearer ${docBToken}`)).status,
    ).toBe(200);

    // Archive excludes from default active list, visible in archived list, then restore brings it back
    const archiveRes = await request(app)
      .post(`/api/v1/patients/${patientId}/archive`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(archiveRes.status).toBe(200);
    expect(archiveRes.body.data.isArchived).toBe(true);

    const activeList = await request(app)
      .get(`/api/v1/patients?doctorId=${docBId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(activeList.body.data.some((p: { id: string }) => p.id === patientId)).toBe(false);

    const archivedList = await request(app)
      .get(`/api/v1/patients?status=archived&doctorId=${docBId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(archivedList.body.data.some((p: { id: string }) => p.id === patientId)).toBe(true);

    const restoreRes = await request(app)
      .post(`/api/v1/patients/${patientId}/restore`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.data.isArchived).toBe(false);

    const todayIst = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    const dateFiltered = await request(app)
      .get(`/api/v1/patients?createdFrom=${todayIst}&createdTo=${todayIst}&doctorId=${docBId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dateFiltered.status).toBe(200);
    expect(dateFiltered.body.data.some((p: { id: string }) => p.id === patientId)).toBe(true);

    // Audit trail contains create, reassign, archive, restore
    const auditLogs = await pool.query<{ action: string }>(
      `SELECT action FROM audit_logs WHERE entity_type = 'patient' AND entity_id = $1::uuid ORDER BY created_at ASC`,
      [patientId],
    );
    expect(auditLogs.rows.map((r) => r.action)).toEqual([
      'PATIENT_CREATED',
      'PATIENT_REASSIGNED',
      'PATIENT_ARCHIVED',
      'PATIENT_RESTORED',
    ]);
  });
});
