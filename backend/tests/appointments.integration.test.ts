import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { checkDatabaseHealth, closeDatabasePool, pool } from '../src/config/database';
import { env } from '../src/config/env';
import { runMigrations } from '../src/database/migrate';
import { runSeeds } from '../src/database/seed';
import {
  createBatchAppointmentsSchema,
  expandScheduleDates,
} from '../src/modules/appointments/appointments.validator';

describe('Batch Schedule Date Expansion & Validation Unit Tests', () => {
  it('expands date ranges with weekday filters, deduplicates dates, and enforces max 60 dates', () => {
    // 2027-04-05 (Mon) through 2027-04-11 (Sun), Mon/Wed/Fri = Apr 5, 7, 9
    const expanded = expandScheduleDates(undefined, {
      from: '2027-04-05',
      to: '2027-04-11',
      daysOfWeek: [1, 3, 5],
    });
    expect(expanded.error).toBeUndefined();
    expect(expanded.dates).toEqual(['2027-04-05', '2027-04-07', '2027-04-09']);

    const reversed = expandScheduleDates(undefined, {
      from: '2027-04-10',
      to: '2027-04-05',
    });
    expect(reversed.error).toContain('End date cannot be earlier');

    const overLimit = expandScheduleDates(undefined, {
      from: '2027-01-01',
      to: '2027-03-15',
    });
    expect(overLimit.error).toContain('at most 60 dates');

    const validSchema = createBatchAppointmentsSchema.safeParse({
      patientId: crypto.randomUUID(),
      dates: ['2027-04-05', '2027-04-07', '2027-04-05'],
      startTime: '10:00',
      durationMinutes: 30,
    });
    expect(validSchema.success).toBe(true);
  });
});

const dbAvailable = await checkDatabaseHealth();

describe.skipIf(!dbAvailable)('Phase 3 PRD: Appointments & Calendar Integration Tests', () => {
  const app = createApp();
  let adminToken = '';
  let doctorRoleId = '';
  let limitedRoleId = '';
  let docAId = '';
  let docAToken = '';
  let docBId = '';
  let docBToken = '';
  let inactiveDocId = '';
  let nonDocUserId = '';
  let limitedDocToken = '';
  let patAId = '';
  let patBId = '';
  let archivedPatId = '';

  beforeAll(async () => {
    await runMigrations();
    await runSeeds();

    const adminLogin = await request(app).post('/api/v1/auth/login').send({
      email: env.BOOTSTRAP_ADMIN_EMAIL,
      password: env.BOOTSTRAP_ADMIN_PASSWORD,
    });
    expect(adminLogin.status).toBe(200);
    adminToken = adminLogin.body.data.accessToken;

    const rolesRes = await request(app)
      .get('/api/v1/roles')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(rolesRes.status).toBe(200);
    doctorRoleId = rolesRes.body.data.find((r: { slug: string }) => r.slug === 'DOCTOR').id;

    const suffix = crypto.randomUUID().slice(0, 8);

    const resA = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Dr. Phase3 Alpha',
        email: `p3doca.${suffix}@clinic.local`,
        password: 'DoctorPass@123',
        roleIds: [doctorRoleId],
        doctorProfile: { doctorCode: `DOC-P3A-${suffix}` },
      });
    expect(resA.status).toBe(201);
    docAId = resA.body.data.id;

    const resB = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Dr. Phase3 Beta',
        email: `p3docb.${suffix}@clinic.local`,
        password: 'DoctorPass@123',
        roleIds: [doctorRoleId],
        doctorProfile: { doctorCode: `DOC-P3B-${suffix}` },
      });
    expect(resB.status).toBe(201);
    docBId = resB.body.data.id;

    const resInactive = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Dr. Phase3 Inactive',
        email: `p3docoff.${suffix}@clinic.local`,
        password: 'DoctorPass@123',
        roleIds: [doctorRoleId],
        doctorProfile: { doctorCode: `DOC-P3I-${suffix}` },
      });
    expect(resInactive.status).toBe(201);
    inactiveDocId = resInactive.body.data.id;

    const deactivateRes = await request(app)
      .patch(`/api/v1/users/${inactiveDocId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(deactivateRes.status).toBe(200);

    // Custom role without appointments.view_audit for permission-gating checks
    const permsRes = await request(app)
      .get('/api/v1/permissions')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(permsRes.status).toBe(200);
    const apptViewPerm = permsRes.body.data.find(
      (p: { permissionKey: string }) => p.permissionKey === 'appointments.view',
    );
    expect(apptViewPerm).toBeTruthy();

    const limitedRoleRes = await request(app)
      .post('/api/v1/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Appt Viewer ${suffix}`,
        slug: `APPT_VIEWER_${suffix}`.toUpperCase().replace(/[^A-Z0-9_]/g, '_'),
        description: 'View-only appointment role without audit permission',
      });
    expect(limitedRoleRes.status).toBe(201);
    limitedRoleId = limitedRoleRes.body.data.id;

    const assignPermsRes = await request(app)
      .put(`/api/v1/roles/${limitedRoleId}/permissions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ permissionIds: [apptViewPerm.id] });
    expect(assignPermsRes.status).toBe(200);

    const nonDocRes = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Front Desk Viewer',
        email: `p3viewer.${suffix}@clinic.local`,
        password: 'DoctorPass@123',
        roleIds: [limitedRoleId],
      });
    expect(nonDocRes.status).toBe(201);
    nonDocUserId = nonDocRes.body.data.id;

    docAToken = (
      await request(app).post('/api/v1/auth/login').send({
        email: `p3doca.${suffix}@clinic.local`,
        password: 'DoctorPass@123',
      })
    ).body.data.accessToken;

    docBToken = (
      await request(app).post('/api/v1/auth/login').send({
        email: `p3docb.${suffix}@clinic.local`,
        password: 'DoctorPass@123',
      })
    ).body.data.accessToken;

    limitedDocToken = (
      await request(app).post('/api/v1/auth/login').send({
        email: `p3viewer.${suffix}@clinic.local`,
        password: 'DoctorPass@123',
      })
    ).body.data.accessToken;

    patAId = (
      await request(app)
        .post('/api/v1/patients')
        .set('Authorization', `Bearer ${docAToken}`)
        .send({ fullName: 'Phase3 Patient Alpha', phone: '9811110001' })
    ).body.data.id;

    patBId = (
      await request(app)
        .post('/api/v1/patients')
        .set('Authorization', `Bearer ${docBToken}`)
        .send({ fullName: 'Phase3 Patient Beta', phone: '9811110002' })
    ).body.data.id;

    archivedPatId = (
      await request(app)
        .post('/api/v1/patients')
        .set('Authorization', `Bearer ${docAToken}`)
        .send({ fullName: 'Phase3 Archived Patient', phone: '9811110003' })
    ).body.data.id;

    const archiveRes = await request(app)
      .post(`/api/v1/patients/${archivedPatId}/archive`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({ reason: 'Test archived patient rejection' });
    expect(archiveRes.status).toBe(200);
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  it('verifies migration 005 schema, appointment codes, duration bounds, and target validation', async () => {
    const colCheck = await pool.query(`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_name = 'appointments'
        AND column_name IN ('appointment_code', 'cancellation_reason', 'cancelled_at', 'cancelled_by')
    `);
    expect(colCheck.rows.length).toBe(4);

    // Duration < 10 minutes rejected
    const tooShort = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        patientId: patAId,
        appointmentDate: '2027-01-10',
        startTime: '09:00',
        endTime: '09:05',
      });
    expect(tooShort.status).toBe(400);

    // Duration > 240 minutes rejected
    const tooLong = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        patientId: patAId,
        appointmentDate: '2027-01-10',
        startTime: '09:00',
        durationMinutes: 250,
      });
    expect(tooLong.status).toBe(400);

    // endTime <= startTime rejected
    const inverted = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        patientId: patAId,
        appointmentDate: '2027-01-10',
        startTime: '10:00',
        endTime: '09:30',
      });
    expect(inverted.status).toBe(400);

    // Archived patient rejected
    const archivedRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        patientId: archivedPatId,
        appointmentDate: '2027-01-10',
        startTime: '09:00',
        durationMinutes: 30,
      });
    expect([400, 404, 409]).toContain(archivedRes.status);

    // Inactive doctor rejected when booked by admin
    const inactiveDocRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        patientId: patAId,
        doctorId: inactiveDocId,
        appointmentDate: '2027-01-10',
        startTime: '09:00',
        durationMinutes: 30,
      });
    expect([400, 404]).toContain(inactiveDocRes.status);

    // Non-doctor user rejected as assigned doctor
    const nonDocRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        patientId: patAId,
        doctorId: nonDocUserId,
        appointmentDate: '2027-01-10',
        startTime: '09:00',
        durationMinutes: 30,
      });
    expect([400, 404]).toContain(nonDocRes.status);

    // Valid concurrent creations on different non-overlapping slots generate distinct APT-YYYY-XXXXXX codes
    const [ok1, ok2] = await Promise.all([
      request(app)
        .post('/api/v1/appointments')
        .set('Authorization', `Bearer ${docAToken}`)
        .send({
          patientId: patAId,
          appointmentDate: '2027-01-10',
          startTime: '09:00',
          durationMinutes: 30,
          reason: 'Consultation A1',
          notes: 'Private clinical note A1',
        }),
      request(app)
        .post('/api/v1/appointments')
        .set('Authorization', `Bearer ${docAToken}`)
        .send({
          patientId: patAId,
          appointmentDate: '2027-01-10',
          startTime: '09:30',
          endTime: '10:00',
          reason: 'Back-to-back Consultation A2',
        }),
    ]);

    expect(ok1.status).toBe(201);
    expect(ok2.status).toBe(201);
    expect(ok1.body.data.appointmentCode).toMatch(/^APT-\d{4}-\d{6}$/);
    expect(ok2.body.data.appointmentCode).toMatch(/^APT-\d{4}-\d{6}$/);
    expect(ok1.body.data.appointmentCode).not.toBe(ok2.body.data.appointmentCode);
    expect(ok1.body.data.doctorId).toBe(docAId);
  });

  it('prevents concurrent overlapping double-booking, isolates doctors, and frees cancelled/no-show slots', async () => {
    const slotDate = '2027-01-12';

    // Anti-spoofing: Doctor A attempting to book for Doctor B cannot assign Doctor B
    const spoofRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        patientId: patAId,
        doctorId: docBId,
        appointmentDate: slotDate,
        startTime: '08:00',
        durationMinutes: 30,
      });
    expect([201, 403]).toContain(spoofRes.status);
    if (spoofRes.status === 201) {
      expect(spoofRes.body.data.doctorId).toBe(docAId);
    }

    // Concurrent race for identical slot on Doctor A -> exactly one 201 and one 409
    const [race1, race2] = await Promise.all([
      request(app)
        .post('/api/v1/appointments')
        .set('Authorization', `Bearer ${docAToken}`)
        .send({
          patientId: patAId,
          appointmentDate: slotDate,
          startTime: '11:00',
          endTime: '11:30',
          reason: 'Race 1',
        }),
      request(app)
        .post('/api/v1/appointments')
        .set('Authorization', `Bearer ${docAToken}`)
        .send({
          patientId: patAId,
          appointmentDate: slotDate,
          startTime: '11:15',
          endTime: '11:45',
          reason: 'Race 2',
        }),
    ]);

    const statuses = [race1.status, race2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const created = race1.status === 201 ? race1.body.data : race2.body.data;
    const conflict = race1.status === 409 ? race1.body : race2.body;
    expect(conflict.error?.code).toBe('SCHEDULE_CONFLICT');
    expect(conflict.message).not.toContain('Phase3 Patient');

    // Doctor B can freely book the exact same time slot
    const docBSameSlot = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${docBToken}`)
      .send({
        patientId: patBId,
        appointmentDate: slotDate,
        startTime: '11:00',
        endTime: '11:30',
        reason: 'Doctor B same time',
      });
    expect(docBSameSlot.status).toBe(201);

    // Doctor B cannot view/cancel/reschedule Doctor A's appointment
    const docBReadA = await request(app)
      .get(`/api/v1/appointments/${created.id}`)
      .set('Authorization', `Bearer ${docBToken}`);
    expect([403, 404]).toContain(docBReadA.status);

    // Availability check returns false while active, true when excluding current appointment
    const availBusy = await request(app)
      .get('/api/v1/appointments/availability')
      .set('Authorization', `Bearer ${docAToken}`)
      .query({ date: slotDate, startTime: '11:00', endTime: '11:30' });
    expect(availBusy.status).toBe(200);
    expect(availBusy.body.data.available).toBe(false);

    const availSelf = await request(app)
      .get('/api/v1/appointments/availability')
      .set('Authorization', `Bearer ${docAToken}`)
      .query({
        date: slotDate,
        startTime: '11:00',
        endTime: '11:30',
        excludeAppointmentId: created.id,
      });
    expect(availSelf.status).toBe(200);
    expect(availSelf.body.data.available).toBe(true);

    // Cancel frees the slot and records cancellation reason & actor
    const cancelRes = await request(app)
      .post(`/api/v1/appointments/${created.id}/cancel`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({ cancellationReason: 'Patient requested postponement' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.status).toBe('CANCELLED');
    expect(cancelRes.body.data.cancellationReason).toBe('Patient requested postponement');
    expect(cancelRes.body.data.cancelledAt).toBeTruthy();

    // Rebooking the cancelled slot now succeeds
    const rebookRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        patientId: patAId,
        appointmentDate: slotDate,
        startTime: '11:00',
        endTime: '11:30',
        reason: 'Rebooked slot',
      });
    expect(rebookRes.status).toBe(201);

    // NO_SHOW also frees the slot
    const noShowRes = await request(app)
      .post(`/api/v1/appointments/${rebookRes.body.data.id}/no-show`)
      .set('Authorization', `Bearer ${docAToken}`);
    expect(noShowRes.status).toBe(200);
    expect(noShowRes.body.data.status).toBe('NO_SHOW');

    const afterNoShowRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        patientId: patAId,
        appointmentDate: slotDate,
        startTime: '11:00',
        endTime: '11:30',
      });
    expect(afterNoShowRes.status).toBe(201);
  });

  it('enforces state machine transitions, reschedule, assign-doctor, calendar events, and history permissions', async () => {
    const targetDate = '2027-01-15';
    const createRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        patientId: patAId,
        appointmentDate: targetDate,
        startTime: '14:00',
        durationMinutes: 30,
        status: 'SCHEDULED',
        reason: 'Follow-up check',
        notes: 'Confidential doctor note',
      });
    expect(createRes.status).toBe(201);
    const apptId = createRes.body.data.id;

    // Confirm via PATCH
    const confirmRes = await request(app)
      .patch(`/api/v1/appointments/${apptId}`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({ status: 'CONFIRMED' });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.status).toBe('CONFIRMED');

    // Reschedule to 15:00 - 15:45
    const reschedRes = await request(app)
      .post(`/api/v1/appointments/${apptId}/reschedule`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        appointmentDate: targetDate,
        startTime: '15:00',
        durationMinutes: 45,
        reason: 'Patient requested afternoon',
      });
    expect(reschedRes.status).toBe(200);
    expect(reschedRes.body.data.startTime).toContain('15:00');
    expect(reschedRes.body.data.endTime).toContain('15:45');

    // Doctor cannot reassign doctor (missing appointments.assign_doctor)
    const docReassign = await request(app)
      .post(`/api/v1/appointments/${apptId}/assign-doctor`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({ doctorId: docBId });
    expect(docReassign.status).toBe(403);

    // Super Admin can reassign to Doctor B when slot is free
    const adminReassign = await request(app)
      .post(`/api/v1/appointments/${apptId}/assign-doctor`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ doctorId: docBId });
    expect(adminReassign.status).toBe(200);
    expect(adminReassign.body.data.doctorId).toBe(docBId);

    // Calendar events endpoint omits sensitive clinical notes and returns expected summary fields
    const calRes = await request(app)
      .get('/api/v1/calendar/events')
      .set('Authorization', `Bearer ${docBToken}`)
      .query({ from: targetDate, to: targetDate, view: 'day' });
    expect(calRes.status).toBe(200);
    const foundEvent = calRes.body.data.find((e: { id: string }) => e.id === apptId);
    expect(foundEvent).toBeTruthy();
    expect(foundEvent).not.toHaveProperty('notes');
    expect(foundEvent.appointmentCode).toMatch(/^APT-/);

    // Complete appointment (by new owner Doctor B)
    const completeRes = await request(app)
      .post(`/api/v1/appointments/${apptId}/complete`)
      .set('Authorization', `Bearer ${docBToken}`);
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.data.status).toBe('COMPLETED');

    // Terminal COMPLETED blocks further cancel, reschedule, no-show, and backward status changes
    const cancelCompleted = await request(app)
      .post(`/api/v1/appointments/${apptId}/cancel`)
      .set('Authorization', `Bearer ${docBToken}`)
      .send({ cancellationReason: 'Too late' });
    expect(cancelCompleted.status).toBe(409);

    const reschedCompleted = await request(app)
      .post(`/api/v1/appointments/${apptId}/reschedule`)
      .set('Authorization', `Bearer ${docBToken}`)
      .send({ appointmentDate: targetDate, startTime: '16:00', durationMinutes: 30 });
    expect(reschedCompleted.status).toBe(409);

    const patchCompleted = await request(app)
      .patch(`/api/v1/appointments/${apptId}`)
      .set('Authorization', `Bearer ${docBToken}`)
      .send({ status: 'SCHEDULED' });
    expect(patchCompleted.status).toBe(409);

    // History endpoint requires appointments.view_audit
    const limitedHistory = await request(app)
      .get(`/api/v1/appointments/${apptId}/history`)
      .set('Authorization', `Bearer ${limitedDocToken}`);
    expect(limitedHistory.status).toBe(403);

    const adminHistory = await request(app)
      .get(`/api/v1/appointments/${apptId}/history`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminHistory.status).toBe(200);
    expect(adminHistory.body.data.length).toBeGreaterThanOrEqual(4);

    // List pagination & chronological sorting
    const listRes = await request(app)
      .get('/api/v1/appointments')
      .set('Authorization', `Bearer ${adminToken}`)
      .query({ page: 1, limit: 2, sortBy: 'appointment_date', sortOrder: 'asc' });
    expect(listRes.status).toBe(200);
    expect(listRes.body.meta.limit).toBe(2);
    expect(listRes.body.data.length).toBeLessThanOrEqual(2);
  });

  it('supports batch multi-date and date-range scheduling, conflict rollback, and skipConflicts mode', async () => {
    const batchDates = ['2027-04-05', '2027-04-07', '2027-04-09'];

    // Create a blocking conflict on 2027-04-07 10:00
    const blockerRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        patientId: patAId,
        appointmentDate: '2027-04-07',
        startTime: '10:00',
        durationMinutes: 30,
        reason: 'Existing blocker',
      });
    expect(blockerRes.status).toBe(201);

    // Batch availability check flags only 2027-04-07 as unavailable
    const batchAvail = await request(app)
      .post('/api/v1/appointments/availability/batch')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        dates: batchDates,
        startTime: '10:00',
        durationMinutes: 30,
      });
    expect(batchAvail.status).toBe(200);
    expect(batchAvail.body.data.allAvailable).toBe(false);
    const conflictItem = batchAvail.body.data.results.find(
      (r: { date: string }) => r.date === '2027-04-07',
    );
    expect(conflictItem.available).toBe(false);

    // Default atomic batch (skipConflicts: false) rejects all and leaves 2027-04-05 empty
    const atomicFail = await request(app)
      .post('/api/v1/appointments/batch')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        patientId: patAId,
        dates: batchDates,
        startTime: '10:00',
        durationMinutes: 30,
        skipConflicts: false,
      });
    expect(atomicFail.status).toBe(409);
    expect(atomicFail.body.error.details.conflictingDates).toEqual(['2027-04-07']);

    const checkRolledBack = await request(app)
      .get('/api/v1/appointments/availability')
      .set('Authorization', `Bearer ${docAToken}`)
      .query({ date: '2027-04-05', startTime: '10:00', durationMinutes: 30 });
    expect(checkRolledBack.body.data.available).toBe(true);

    // Date-range with weekday filter (Mon/Wed/Fri in 2027-04-05..2027-04-09 -> Apr 5, 7, 9) + skipConflicts: true
    const partialSuccess = await request(app)
      .post('/api/v1/appointments/batch')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        patientId: patAId,
        dateRange: {
          from: '2027-04-05',
          to: '2027-04-09',
          daysOfWeek: [1, 3, 5],
        },
        startTime: '10:00',
        durationMinutes: 30,
        reason: 'Multi-session therapy',
        skipConflicts: true,
      });
    expect(partialSuccess.status).toBe(201);
    expect(partialSuccess.body.data.created.length).toBe(2);
    expect(partialSuccess.body.data.skippedDates).toEqual(['2027-04-07']);
    expect(partialSuccess.body.data.created.map((a: { appointmentDate: string }) => a.appointmentDate)).toEqual([
      '2027-04-05',
      '2027-04-09',
    ]);
  });
});
