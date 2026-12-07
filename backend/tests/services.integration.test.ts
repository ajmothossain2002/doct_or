import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { checkDatabaseHealth, closeDatabasePool, pool } from '../src/config/database';
import { env } from '../src/config/env';
import { runMigrations } from '../src/database/migrate';
import { runSeeds } from '../src/database/seed';

const dbAvailable = await checkDatabaseHealth();

describe.skipIf(!dbAvailable)('Services Catalog & Invoice Line-Item Selection Integration Tests', () => {
  const app = createApp();
  let adminToken = '';
  let doctorRoleId = '';
  let docAToken = '';
  let docBToken = '';
  let patAId = '';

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
    doctorRoleId = rolesRes.body.data.find((r: { slug: string }) => r.slug === 'DOCTOR').id;

    const suffix = crypto.randomUUID().slice(0, 8);

    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Dr. Service Alpha',
        email: `srvdoca.${suffix}@clinic.local`,
        password: 'DoctorPass@123',
        roleIds: [doctorRoleId],
        doctorProfile: { doctorCode: `DOC-SA-${suffix}` },
      });

    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Dr. Service Beta',
        email: `srvdocb.${suffix}@clinic.local`,
        password: 'DoctorPass@123',
        roleIds: [doctorRoleId],
        doctorProfile: { doctorCode: `DOC-SB-${suffix}` },
      });

    docAToken = (
      await request(app).post('/api/v1/auth/login').send({
        email: `srvdoca.${suffix}@clinic.local`,
        password: 'DoctorPass@123',
      })
    ).body.data.accessToken;

    docBToken = (
      await request(app).post('/api/v1/auth/login').send({
        email: `srvdocb.${suffix}@clinic.local`,
        password: 'DoctorPass@123',
      })
    ).body.data.accessToken;

    patAId = (
      await request(app)
        .post('/api/v1/patients')
        .set('Authorization', `Bearer ${docAToken}`)
        .send({ fullName: 'Service Test Patient', phone: '9833330001' })
    ).body.data.id;
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  it('supports services CRUD, duplicate protection, ownership isolation, and clinic-wide shared services', async () => {
    const colCheck = await pool.query(`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_name = 'services' AND column_name IN ('service_code', 'name', 'price_per_day', 'deleted_at')
    `);
    expect(colCheck.rows.length).toBe(4);

    const suffix = crypto.randomUUID().slice(0, 6);

    // Doctor A creates own service with pricePerDay
    const createRes = await request(app)
      .post('/api/v1/services')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        name: `Ward Bed ${suffix}`,
        description: 'General inpatient ward bed charge',
        pricePerDay: 1500,
      });
    expect(createRes.status).toBe(201);
    const docAService = createRes.body.data;
    expect(docAService.serviceCode).toMatch(/^SRV-\d{4}-\d{6}$/);
    expect(docAService.pricePerDay).toBe('1500.00');

    // Duplicate active name in same scope rejected
    const dupRes = await request(app)
      .post('/api/v1/services')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        name: `ward bed ${suffix}`,
        pricePerDay: 1800,
      });
    expect(dupRes.status).toBe(409);

    // Super Admin creates clinic-wide shared service
    const sharedRes = await request(app)
      .post('/api/v1/services')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Clinic Physio ${suffix}`,
        pricePerDay: 750,
      });
    expect(sharedRes.status).toBe(201);
    const sharedService = sharedRes.body.data;
    expect(sharedService.doctorId).toBeNull();

    // Doctor B sees clinic-wide service, does NOT see Doctor A's private service, cannot edit/delete Doctor A's or shared service
    const docBList = await request(app)
      .get('/api/v1/services')
      .set('Authorization', `Bearer ${docBToken}`)
      .query({ search: suffix });
    expect(docBList.status).toBe(200);
    const listedIds = docBList.body.data.map((s: { id: string }) => s.id);
    expect(listedIds).toContain(sharedService.id);
    expect(listedIds).not.toContain(docAService.id);

    const crossEdit = await request(app)
      .patch(`/api/v1/services/${docAService.id}`)
      .set('Authorization', `Bearer ${docBToken}`)
      .send({ pricePerDay: 999 });
    expect(crossEdit.status).toBe(403);

    const editSharedByDoc = await request(app)
      .patch(`/api/v1/services/${sharedService.id}`)
      .set('Authorization', `Bearer ${docBToken}`)
      .send({ pricePerDay: 999 });
    expect(editSharedByDoc.status).toBe(403);
  });

  it('links selected service to invoice line items, computes Days x Price/Day, and preserves invoice snapshots after edit/delete', async () => {
    const suffix = crypto.randomUUID().slice(0, 6);
    const svcRes = await request(app)
      .post('/api/v1/services')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        name: `ICU Care ${suffix}`,
        pricePerDay: 1200,
      });
    expect(svcRes.status).toBe(201);
    const serviceId = svcRes.body.data.id;

    // Create & complete an appointment to get a visit
    const apptRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        patientId: patAId,
        appointmentDate: '2027-03-10',
        startTime: '10:00',
        durationMinutes: 30,
      });
    expect(apptRes.status).toBe(201);

    const completeRes = await request(app)
      .post(`/api/v1/appointments/${apptRes.body.data.id}/complete`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({});
    expect(completeRes.status).toBe(200);
    const visitId = completeRes.body.data.visitId;

    // Issue invoice selecting the service for 3 days (auto-populating pricePerDay = 1200 when unitPrice omitted)
    const invRes = await request(app)
      .post(`/api/v1/visits/${visitId}/invoices`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        status: 'ISSUED',
        lineItems: [{ serviceId, quantity: 3 }],
      });
    expect(invRes.status).toBe(201);
    const invoice = invRes.body.data;
    expect(invoice.totalAmount).toBe('3600.00');
    expect(invoice.lineItems[0].serviceId).toBe(serviceId);
    expect(invoice.lineItems[0].description).toBe(`ICU Care ${suffix}`);
    expect(invoice.lineItems[0].quantity).toBe(3);
    expect(invoice.lineItems[0].unitPrice).toBe('1200.00');

    // Update service price to 2000 and then delete the service
    const updateSvc = await request(app)
      .patch(`/api/v1/services/${serviceId}`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({ pricePerDay: 2000 });
    expect(updateSvc.status).toBe(200);

    const delSvc = await request(app)
      .delete(`/api/v1/services/${serviceId}`)
      .set('Authorization', `Bearer ${docAToken}`);
    expect(delSvc.status).toBe(200);
    expect(delSvc.body.data.isDeleted).toBe(true);

    // Existing invoice & PDF still retain original 1200/day & 3600.00 total
    const persistedInv = await request(app)
      .get(`/api/v1/invoices/${invoice.id}`)
      .set('Authorization', `Bearer ${docAToken}`);
    expect(persistedInv.status).toBe(200);
    expect(persistedInv.body.data.totalAmount).toBe('3600.00');
    expect(persistedInv.body.data.lineItems[0].unitPrice).toBe('1200.00');

    const pdfRes = await request(app)
      .get(`/api/v1/invoices/${invoice.id}/pdf`)
      .set('Authorization', `Bearer ${docAToken}`);
    expect(pdfRes.status).toBe(200);
    expect(Buffer.from(pdfRes.body).toString('latin1')).toContain('3600.00');

    // New invoice referencing the deleted service is rejected
    const appt2 = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        patientId: patAId,
        appointmentDate: '2027-03-11',
        startTime: '10:00',
        durationMinutes: 30,
      });
    const comp2 = await request(app)
      .post(`/api/v1/appointments/${appt2.body.data.id}/complete`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({});

    const deletedUseRes = await request(app)
      .post(`/api/v1/visits/${comp2.body.data.visitId}/invoices`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        status: 'ISSUED',
        lineItems: [{ serviceId, quantity: 2 }],
      });
    expect(deletedUseRes.status).toBe(400);

    // Restoring service makes it usable again with updated price 2000/day
    const restoreRes = await request(app)
      .post(`/api/v1/services/${serviceId}/restore`)
      .set('Authorization', `Bearer ${docAToken}`);
    expect(restoreRes.status).toBe(200);

    const restoredInvRes = await request(app)
      .post(`/api/v1/visits/${comp2.body.data.visitId}/invoices`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        status: 'ISSUED',
        lineItems: [{ serviceId, quantity: 2 }],
      });
    expect(restoredInvRes.status).toBe(201);
    expect(restoredInvRes.body.data.totalAmount).toBe('4000.00');
  });
});
