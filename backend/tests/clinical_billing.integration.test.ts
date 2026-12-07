import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { checkDatabaseHealth, closeDatabasePool } from '../src/config/database';
import { env } from '../src/config/env';
import { runMigrations } from '../src/database/migrate';
import { runSeeds } from '../src/database/seed';

const dbAvailable = await checkDatabaseHealth();

describe.skipIf(!dbAvailable)('Phases 3-5: Calendar, Invoicing, PDF & Income Reports Integration Tests', () => {
  const app = createApp();
  let adminToken = '';
  let doctorRoleId = '';
  let docAToken = '';
  let docBId = '';
  let docBToken = '';
  let patAId = '';
  let patBId = '';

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
    const emailA = `clinica.${suffix}@clinic.local`;
    const emailB = `clinicb.${suffix}@clinic.local`;

    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Dr. Clinic A',
        email: emailA,
        password: 'DoctorPass@123',
        roleIds: [doctorRoleId],
        doctorProfile: { doctorCode: `DOC-CA-${suffix}` },
      });

    const resB = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Dr. Clinic B',
        email: emailB,
        password: 'DoctorPass@123',
        roleIds: [doctorRoleId],
        doctorProfile: { doctorCode: `DOC-CB-${suffix}` },
      });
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

    patAId = (
      await request(app)
        .post('/api/v1/patients')
        .set('Authorization', `Bearer ${docAToken}`)
        .send({ fullName: 'Patient Alpha', phone: '9800000001' })
    ).body.data.id;

    patBId = (
      await request(app)
        .post('/api/v1/patients')
        .set('Authorization', `Bearer ${docBToken}`)
        .send({ fullName: 'Patient Beta', phone: '9800000002' })
    ).body.data.id;
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  it('schedules appointments, prevents overlaps, enforces doctor isolation, and frees cancelled slots', async () => {
    const visitDate = '2026-12-20';

    const badTimeRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        patientId: patAId,
        appointmentDate: visitDate,
        startTime: '11:00',
        endTime: '10:30',
      });
    expect(badTimeRes.status).toBe(400);

    const crossPatientRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        patientId: patBId,
        appointmentDate: visitDate,
        startTime: '10:00',
        endTime: '10:30',
      });
    expect(crossPatientRes.status).toBe(403);

    const createRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        patientId: patAId,
        appointmentDate: visitDate,
        startTime: '10:00',
        endTime: '10:30',
        reason: 'Initial consultation',
      });
    expect(createRes.status).toBe(201);
    const apptId = createRes.body.data.id;

    // Overlapping slot for Doctor A must be rejected
    const overlapRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        patientId: patAId,
        appointmentDate: visitDate,
        startTime: '10:15',
        endTime: '10:45',
      });
    expect(overlapRes.status).toBe(409);
    expect(overlapRes.body.error.code).toBe('SCHEDULE_CONFLICT');

    // Doctor B cannot view or modify Doctor A's appointment
    const crossGet = await request(app)
      .get(`/api/v1/appointments/${apptId}`)
      .set('Authorization', `Bearer ${docBToken}`);
    expect(crossGet.status).toBe(403);

    // Cancel appointment -> slot becomes available again
    const cancelRes = await request(app)
      .delete(`/api/v1/appointments/${apptId}`)
      .set('Authorization', `Bearer ${docAToken}`);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.status).toBe('CANCELLED');

    const rebookRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        patientId: patAId,
        appointmentDate: visitDate,
        startTime: '10:00',
        endTime: '10:30',
      });
    expect(rebookRes.status).toBe(201);
  });

  it('creates invoices with per-visit fees, records payments/refunds, exports PDF, and reconciles income reports', async () => {
    const visitDate = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());

    const apptRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        patientId: patAId,
        appointmentDate: visitDate,
        startTime: '14:00',
        endTime: '14:30',
        reason: 'Cardiology consult',
      });
    expect(apptRes.status).toBe(201);
    const apptId = apptRes.body.data.id;

    await request(app)
      .patch(`/api/v1/appointments/${apptId}`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({ status: 'COMPLETED' });

    const invRes = await request(app)
      .post('/api/v1/invoices')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        appointmentId: apptId,
        discountAmount: 100,
        taxAmount: 90,
        lineItems: [
          { description: 'Consultation Fee', quantity: 1, unitPrice: 750 },
          { description: 'ECG Screening', quantity: 1, unitPrice: 250 },
        ],
      });
    expect(invRes.status).toBe(201);
    const invoice = invRes.body.data;
    expect(invoice.invoiceNumber).toMatch(/^INV-(?:\d{4}-)?\d{4,}$/);
    expect(invoice.subtotalAmount).toBe('1000.00');
    expect(invoice.totalAmount).toBe('990.00');
    expect(invoice.paymentStatus).toBe('UNPAID');

    // Duplicate active invoice for same appointment rejected
    const dupInvRes = await request(app)
      .post('/api/v1/invoices')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        appointmentId: apptId,
        lineItems: [{ description: 'Duplicate', quantity: 1, unitPrice: 100 }],
      });
    expect(dupInvRes.status).toBe(409);

    // Partial payment -> Full payment -> Partial refund
    const pay1 = await request(app)
      .post(`/api/v1/invoices/${invoice.id}/payments`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({ entryType: 'PAYMENT', amount: 490, paymentMethod: 'UPI', referenceNumber: 'UPI-1' });
    expect(pay1.status).toBe(201);
    expect(pay1.body.data.paymentStatus).toBe('PARTIAL');

    const pay2 = await request(app)
      .post(`/api/v1/invoices/${invoice.id}/payments`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({ entryType: 'PAYMENT', amount: 500, paymentMethod: 'CASH' });
    expect(pay2.status).toBe(201);
    expect(pay2.body.data.paymentStatus).toBe('PAID');

    const refund1 = await request(app)
      .post(`/api/v1/invoices/${invoice.id}/payments`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({ entryType: 'REFUND', amount: 100, paymentMethod: 'UPI', notes: 'Adjustment' });
    expect(refund1.status).toBe(201);
    expect(refund1.body.data.paymentStatus).toBe('PARTIAL');
    expect(refund1.body.data.outstandingAmount).toBe('100.00');

    // PDF download succeeds for owner and returns valid PDF header
    const pdfRes = await request(app)
      .get(`/api/v1/invoices/${invoice.id}/pdf`)
      .set('Authorization', `Bearer ${docAToken}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(Buffer.from(pdfRes.body).toString('latin1').startsWith('%PDF-1.4')).toBe(true);

    // Doctor B cannot view or download Doctor A's invoice
    const crossInv = await request(app)
      .get(`/api/v1/invoices/${invoice.id}`)
      .set('Authorization', `Bearer ${docBToken}`);
    expect(crossInv.status).toBe(403);

    const crossPdf = await request(app)
      .get(`/api/v1/invoices/${invoice.id}/pdf`)
      .set('Authorization', `Bearer ${docBToken}`);
    expect(crossPdf.status).toBe(403);

    // Daily & Monthly reports isolate Doctor A from Doctor B (even if Doctor A passes doctorId=docBId)
    const dailyA = await request(app)
      .get(`/api/v1/reports/income/daily?startDate=${visitDate}&endDate=${visitDate}&doctorId=${docBId}`)
      .set('Authorization', `Bearer ${docAToken}`);
    expect(dailyA.status).toBe(200);
    expect(dailyA.body.data.totals.invoicedAmount).toBe('990.00');
    expect(dailyA.body.data.totals.paidAmount).toBe('990.00');
    expect(dailyA.body.data.totals.refundedAmount).toBe('100.00');
    expect(dailyA.body.data.totals.netCollectedAmount).toBe('890.00');
    expect(dailyA.body.data.totals.outstandingAmount).toBe('100.00');

    const dailyB = await request(app)
      .get(`/api/v1/reports/income/daily?startDate=${visitDate}&endDate=${visitDate}`)
      .set('Authorization', `Bearer ${docBToken}`);
    expect(dailyB.status).toBe(200);
    expect(dailyB.body.data.totals.invoicedAmount).toBe('0.00');

    const istYear = Number(visitDate.slice(0, 4));
    const monthlyA = await request(app)
      .get(`/api/v1/reports/income/monthly?year=${istYear}`)
      .set('Authorization', `Bearer ${docAToken}`);
    expect(monthlyA.status).toBe(200);
    expect(monthlyA.body.data.totals.netCollectedAmount).toBe('890.00');
  });
});
