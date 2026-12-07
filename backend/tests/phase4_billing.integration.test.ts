import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { checkDatabaseHealth, closeDatabasePool, pool } from '../src/config/database';
import { env } from '../src/config/env';
import { runMigrations } from '../src/database/migrate';
import { runSeeds } from '../src/database/seed';
import { computeInvoiceTotals } from '../src/shared/utils/money';

describe('Phase 4 Monetary Calculation Unit Tests', () => {
  it('computes decimal quantities, fixed/percent discounts, and taxes without IEEE-754 drift', () => {
    const res = computeInvoiceTotals({
      lineItems: [
        { description: 'Consultation', quantity: 1, unitPrice: 750.5 },
        { description: 'Procedure Session', quantity: 1.5, unitPrice: 200.1 },
      ],
      discountType: 'PERCENT',
      discountValue: 10,
      taxRate: 18,
    });

    // 750.50 + 300.15 = 1050.65; 10% discount = 105.07 (half-up); taxable = 945.58; 18% tax = 170.20; total = 1115.78
    expect(res.subtotalStr).toBe('1050.65');
    expect(res.discountStr).toBe('105.07');
    expect(res.taxStr).toBe('170.20');
    expect(res.totalStr).toBe('1115.78');
  });

  it('rejects invalid quantities, negative prices, and excessive discounts', () => {
    expect(() =>
      computeInvoiceTotals({
        lineItems: [{ description: 'Bad qty', quantity: 0, unitPrice: 100 }],
      }),
    ).toThrow();
    expect(() =>
      computeInvoiceTotals({
        lineItems: [{ description: 'Bad price', quantity: 1, unitPrice: -10 }],
      }),
    ).toThrow();
    expect(() =>
      computeInvoiceTotals({
        lineItems: [{ description: 'Consult', quantity: 1, unitPrice: 100 }],
        discountType: 'FIXED',
        discountValue: 150,
      }),
    ).toThrow();
  });
});

const dbAvailable = await checkDatabaseHealth();

describe.skipIf(!dbAvailable)('Phase 4 PRD: Visits, Invoices, Payments & PDF Integration Tests', () => {
  const app = createApp();
  let adminToken = '';
  let doctorRoleId = '';
  let docAId = '';
  let docAToken = '';
  let docBToken = '';
  let visitViewerToken = '';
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

    const resA = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Dr. Phase4 Alpha',
        email: `p4doca.${suffix}@clinic.local`,
        password: 'DoctorPass@123',
        roleIds: [doctorRoleId],
        doctorProfile: { doctorCode: `DOC-P4A-${suffix}`, qualification: 'MBBS, MD' },
      });
    expect(resA.status).toBe(201);
    docAId = resA.body.data.id;

    const resB = await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Dr. Phase4 Beta',
        email: `p4docb.${suffix}@clinic.local`,
        password: 'DoctorPass@123',
        roleIds: [doctorRoleId],
        doctorProfile: { doctorCode: `DOC-P4B-${suffix}` },
      });
    expect(resB.status).toBe(201);

    // Custom admin-scoped role with visits.view + appointments.view_all + invoices.view_all (NO visits.update_summary)
    const permsRes = await request(app)
      .get('/api/v1/permissions')
      .set('Authorization', `Bearer ${adminToken}`);
    const wantedKeys = ['visits.view', 'appointments.view', 'appointments.view_all', 'invoices.view'];
    const permIds = permsRes.body.data
      .filter((p: { permissionKey: string }) => wantedKeys.includes(p.permissionKey))
      .map((p: { id: string }) => p.id);

    const viewerRoleRes = await request(app)
      .post('/api/v1/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Billing Desk ${suffix}`,
        slug: `BILLING_DESK_${suffix}`.toUpperCase().replace(/[^A-Z0-9_]/g, '_'),
        description: 'Can view visits without viewing or updating restricted visit summaries',
      });
    expect(viewerRoleRes.status).toBe(201);
    const viewerRoleId = viewerRoleRes.body.data.id;

    await request(app)
      .put(`/api/v1/roles/${viewerRoleId}/permissions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ permissionIds: permIds });

    await request(app)
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        fullName: 'Billing Clerk',
        email: `p4clerk.${suffix}@clinic.local`,
        password: 'DoctorPass@123',
        roleIds: [viewerRoleId],
      });

    docAToken = (
      await request(app).post('/api/v1/auth/login').send({
        email: `p4doca.${suffix}@clinic.local`,
        password: 'DoctorPass@123',
      })
    ).body.data.accessToken;

    docBToken = (
      await request(app).post('/api/v1/auth/login').send({
        email: `p4docb.${suffix}@clinic.local`,
        password: 'DoctorPass@123',
      })
    ).body.data.accessToken;

    visitViewerToken = (
      await request(app).post('/api/v1/auth/login').send({
        email: `p4clerk.${suffix}@clinic.local`,
        password: 'DoctorPass@123',
      })
    ).body.data.accessToken;

    patAId = (
      await request(app)
        .post('/api/v1/patients')
        .set('Authorization', `Bearer ${docAToken}`)
        .send({ fullName: 'Phase4 Patient Alpha', phone: '9822220001' })
    ).body.data.id;
  });

  afterAll(async () => {
    await closeDatabasePool();
  });

  it('verifies schema invariants, no doctor consultation_fee, visit completion, and summary permissions', async () => {
    const feeCol = await pool.query(`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_name = 'doctor_profiles' AND column_name = 'consultation_fee'
    `);
    expect(feeCol.rows.length).toBe(0);

    const visitCols = await pool.query(`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_name = 'visits' AND column_name IN ('visit_code', 'appointment_id', 'summary')
    `);
    expect(visitCols.rows.length).toBe(3);

    // Schedule two appointments
    const apptRes = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        patientId: patAId,
        appointmentDate: '2027-02-10',
        startTime: '10:00',
        durationMinutes: 30,
        reason: 'Follow-up evaluation',
      });
    expect(apptRes.status).toBe(201);
    const apptId = apptRes.body.data.id;

    // Cannot create invoice for uncompleted appointment
    const uncompletedInv = await request(app)
      .post('/api/v1/invoices')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        appointmentId: apptId,
        lineItems: [{ description: 'Consult', quantity: 1, unitPrice: 600 }],
      });
    expect(uncompletedInv.status).toBe(400);

    // Cancel a separate appointment and verify completion is blocked
    const cancelTarget = await request(app)
      .post('/api/v1/appointments')
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        patientId: patAId,
        appointmentDate: '2027-02-10',
        startTime: '11:00',
        durationMinutes: 30,
      });
    await request(app)
      .post(`/api/v1/appointments/${cancelTarget.body.data.id}/cancel`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({ cancellationReason: 'No longer needed' });

    const completeCancelled = await request(app)
      .post(`/api/v1/appointments/${cancelTarget.body.data.id}/complete`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({});
    expect(completeCancelled.status).toBe(409);

    // Complete eligible appointment with summary -> creates VIS-YYYY-XXXXXX
    const completeRes = await request(app)
      .post(`/api/v1/appointments/${apptId}/complete`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({ summary: 'CONFIDENTIAL_CLINICAL_OUTCOME_NOTE' });
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.data.status).toBe('COMPLETED');
    expect(completeRes.body.data.visitId).toBeTruthy();
    expect(completeRes.body.data.visitCode).toMatch(/^VIS-\d{4}-\d{6}$/);

    const visitId = completeRes.body.data.visitId;

    // Duplicate completion is rejected & does not create duplicate visit rows
    const dupComplete = await request(app)
      .post(`/api/v1/appointments/${apptId}/complete`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({});
    expect(dupComplete.status).toBe(409);

    const visitCount = await pool.query<{ cnt: string }>(
      `SELECT COUNT(*)::text AS cnt FROM visits WHERE appointment_id = $1::uuid`,
      [apptId],
    );
    expect(Number(visitCount.rows[0]!.cnt)).toBe(1);

    // Doctor B cannot read or modify Doctor A's visit
    const docBVisit = await request(app)
      .get(`/api/v1/visits/${visitId}`)
      .set('Authorization', `Bearer ${docBToken}`);
    expect(docBVisit.status).toBe(403);

    // Billing clerk with visits.view (no visits.update_summary) cannot read sensitive summary or PATCH summary
    const clerkVisit = await request(app)
      .get(`/api/v1/visits/${visitId}`)
      .set('Authorization', `Bearer ${visitViewerToken}`);
    expect(clerkVisit.status).toBe(200);
    expect(clerkVisit.body.data.summary).toBeNull();

    const clerkPatch = await request(app)
      .patch(`/api/v1/visits/${visitId}`)
      .set('Authorization', `Bearer ${visitViewerToken}`)
      .send({ summary: 'Tampered' });
    expect(clerkPatch.status).toBe(403);
  });

  it('supports draft/issue/void lifecycle, decimal recalculation, concurrent numbering, payments, and PDF privacy', async () => {
    // Create and complete two appointments for concurrent numbering + lifecycle tests
    const [a1, a2] = await Promise.all([
      request(app)
        .post('/api/v1/appointments')
        .set('Authorization', `Bearer ${docAToken}`)
        .send({
          patientId: patAId,
          appointmentDate: '2027-02-12',
          startTime: '09:00',
          durationMinutes: 30,
        }),
      request(app)
        .post('/api/v1/appointments')
        .set('Authorization', `Bearer ${docAToken}`)
        .send({
          patientId: patAId,
          appointmentDate: '2027-02-12',
          startTime: '10:00',
          durationMinutes: 30,
        }),
    ]);
    expect(a1.status).toBe(201);
    expect(a2.status).toBe(201);

    const [c1, c2] = await Promise.all([
      request(app)
        .post(`/api/v1/appointments/${a1.body.data.id}/complete`)
        .set('Authorization', `Bearer ${docAToken}`)
        .send({ summary: 'SECRET_VISIT_CLINICAL_NOTE_XYZ' }),
      request(app)
        .post(`/api/v1/appointments/${a2.body.data.id}/complete`)
        .set('Authorization', `Bearer ${docAToken}`)
        .send({}),
    ]);
    const visit1Id = c1.body.data.visitId;
    const visit2Id = c2.body.data.visitId;

    // Doctor B cannot create invoice for Doctor A's visit
    const crossInvCreate = await request(app)
      .post(`/api/v1/visits/${visit1Id}/invoices`)
      .set('Authorization', `Bearer ${docBToken}`)
      .send({
        lineItems: [{ description: 'Unauthorized', quantity: 1, unitPrice: 500 }],
      });
    expect(crossInvCreate.status).toBe(403);

    // Concurrent invoice creation on two distinct visits -> unique INV-YYYY-XXXXXX numbers
    const [draft1Res, issued2Res] = await Promise.all([
      request(app)
        .post(`/api/v1/visits/${visit1Id}/invoices`)
        .set('Authorization', `Bearer ${docAToken}`)
        .send({
          status: 'DRAFT',
          discountType: 'FIXED',
          discountValue: 50,
          taxRate: 0,
          notes: 'Reception billing receipt note',
          lineItems: [
            { description: 'Specialist Consultation', quantity: 1, unitPrice: 850 },
            { description: 'Dressing Kit', quantity: 1.5, unitPrice: 100 },
          ],
        }),
      request(app)
        .post(`/api/v1/visits/${visit2Id}/invoices`)
        .set('Authorization', `Bearer ${docAToken}`)
        .send({
          status: 'ISSUED',
          lineItems: [{ description: 'Follow-up Consult', quantity: 1, unitPrice: 400 }],
        }),
    ]);

    expect(draft1Res.status).toBe(201);
    expect(issued2Res.status).toBe(201);
    expect(draft1Res.body.data.invoiceNumber).toMatch(/^INV-\d{4}-\d{6}$/);
    expect(issued2Res.body.data.invoiceNumber).toMatch(/^INV-\d{4}-\d{6}$/);
    expect(draft1Res.body.data.invoiceNumber).not.toBe(issued2Res.body.data.invoiceNumber);

    const draftInv = draft1Res.body.data;
    expect(draftInv.status).toBe('DRAFT');
    // 850 + 1.5*100 = 1000.00 - 50.00 = 950.00
    expect(draftInv.subtotalAmount).toBe('1000.00');
    expect(draftInv.discountAmount).toBe('50.00');
    expect(draftInv.totalAmount).toBe('950.00');
    expect(draftInv.balanceAmount).toBe('950.00');

    // Duplicate invoice for same visit blocked
    const dupVisitInv = await request(app)
      .post(`/api/v1/visits/${visit1Id}/invoices`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({ lineItems: [{ description: 'Dup', quantity: 1, unitPrice: 100 }] });
    expect(dupVisitInv.status).toBe(409);

    // Draft blocks PDF and payment until issued
    const draftPdf = await request(app)
      .get(`/api/v1/invoices/${draftInv.id}/pdf`)
      .set('Authorization', `Bearer ${docAToken}`);
    expect(draftPdf.status).toBe(409);

    const draftPay = await request(app)
      .post(`/api/v1/invoices/${draftInv.id}/payments`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({ amount: 100, paymentMethod: 'CASH' });
    expect(draftPay.status).toBe(409);

    // Edit DRAFT line items cleanly
    const patchDraft = await request(app)
      .patch(`/api/v1/invoices/${draftInv.id}`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        discountType: 'PERCENT',
        discountValue: 10,
        lineItems: [{ description: 'Updated Specialist Consult', quantity: 1, unitPrice: 1000 }],
      });
    expect(patchDraft.status).toBe(200);
    expect(patchDraft.body.data.totalAmount).toBe('900.00');

    // Issue the draft
    const issueRes = await request(app)
      .post(`/api/v1/invoices/${draftInv.id}/issue`)
      .set('Authorization', `Bearer ${docAToken}`);
    expect(issueRes.status).toBe(200);
    expect(issueRes.body.data.status).toBe('ISSUED');

    // Issued invoice financial data is immutable
    const editIssued = await request(app)
      .patch(`/api/v1/invoices/${draftInv.id}`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({ lineItems: [{ description: 'Tamper', quantity: 1, unitPrice: 1 }] });
    expect(editIssued.status).toBe(409);

    // Partial payment (400) -> ISSUED becomes PARTIALLY_PAID
    const pay1 = await request(app)
      .post(`/api/v1/invoices/${draftInv.id}/payments`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({ amount: 400, paymentMethod: 'UPI', referenceNumber: 'UTR-400' });
    expect(pay1.status).toBe(201);
    expect(pay1.body.data.status).toBe('PARTIALLY_PAID');
    expect(pay1.body.data.balanceAmount).toBe('500.00');

    // Over-payment (> 500 balance) rejected
    const overPay = await request(app)
      .post(`/api/v1/invoices/${draftInv.id}/payments`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({ amount: 550, paymentMethod: 'CASH' });
    expect(overPay.status).toBe(400);

    // Concurrent race paying remaining 500 twice -> exactly one 201 and one 400
    const [racePay1, racePay2] = await Promise.all([
      request(app)
        .post(`/api/v1/invoices/${draftInv.id}/payments`)
        .set('Authorization', `Bearer ${docAToken}`)
        .send({ amount: 500, paymentMethod: 'CASH' }),
      request(app)
        .post(`/api/v1/invoices/${draftInv.id}/payments`)
        .set('Authorization', `Bearer ${docAToken}`)
        .send({ amount: 500, paymentMethod: 'CARD' }),
    ]);
    expect([racePay1.status, racePay2.status].sort((a, b) => a - b)).toEqual([201, 400]);

    const finalDetail = await request(app)
      .get(`/api/v1/invoices/${draftInv.id}`)
      .set('Authorization', `Bearer ${docAToken}`);
    expect(finalDetail.status).toBe(200);
    expect(finalDetail.body.data.status).toBe('PAID');
    expect(finalDetail.body.data.paidAmount).toBe('900.00');
    expect(finalDetail.body.data.balanceAmount).toBe('0.00');

    // Payments endpoint works cleanly
    const payHistoryRes = await request(app)
      .get(`/api/v1/invoices/${draftInv.id}/payments`)
      .set('Authorization', `Bearer ${docAToken}`);
    expect(payHistoryRes.status).toBe(200);
    expect(payHistoryRes.body.data.length).toBe(2);
    expect(payHistoryRes.body.data[0].paymentNumber).toMatch(/^PAY-\d{4}-\d{6}$/);

    // Voiding a PAID invoice without refunding is rejected
    const voidPaid = await request(app)
      .post(`/api/v1/invoices/${draftInv.id}/void`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({ voidReason: 'Attempt void paid' });
    expect(voidPaid.status).toBe(409);

    // PDF verification: unauthenticated blocked, Doctor B blocked, Owner succeeds, omits clinical summary
    const anonPdf = await request(app).get(`/api/v1/invoices/${draftInv.id}/pdf`);
    expect(anonPdf.status).toBe(401);

    const crossPdf = await request(app)
      .get(`/api/v1/invoices/${draftInv.id}/pdf`)
      .set('Authorization', `Bearer ${docBToken}`);
    expect(crossPdf.status).toBe(403);

    const ownerPdf = await request(app)
      .get(`/api/v1/invoices/${draftInv.id}/pdf`)
      .set('Authorization', `Bearer ${docAToken}`);
    expect(ownerPdf.status).toBe(200);
    expect(ownerPdf.headers['content-type']).toContain('application/pdf');
    expect(ownerPdf.headers['content-disposition']).toContain(
      `filename="invoice-${draftInv.invoiceNumber}.pdf"`,
    );
    const pdfText = Buffer.from(ownerPdf.body).toString('latin1');
    expect(pdfText.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfText).toContain('Days');
    expect(pdfText).toContain(draftInv.invoiceNumber);
    expect(pdfText).toContain('900.00');
    expect(pdfText).not.toContain('SECRET_VISIT_CLINICAL_NOTE_XYZ');

    // Voiding unpaid issued invoice #2 preserves history and allows reissuing on visit #2
    const voidRes = await request(app)
      .post(`/api/v1/invoices/${issued2Res.body.data.id}/void`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({ voidReason: 'Entered wrong amount' });
    expect(voidRes.status).toBe(200);
    expect(voidRes.body.data.status).toBe('VOID');
    expect(voidRes.body.data.voidReason).toBe('Entered wrong amount');

    const reissueRes = await request(app)
      .post(`/api/v1/visits/${visit2Id}/invoices`)
      .set('Authorization', `Bearer ${docAToken}`)
      .send({
        status: 'ISSUED',
        lineItems: [{ description: 'Corrected Follow-up', quantity: 1, unitPrice: 450 }],
      });
    expect(reissueRes.status).toBe(201);
    expect(reissueRes.body.data.invoiceNumber).not.toBe(issued2Res.body.data.invoiceNumber);
    expect(docAId).toBeTruthy();
  });
});
