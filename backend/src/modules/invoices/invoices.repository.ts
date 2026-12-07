import { PoolClient } from 'pg';
import { pool } from '../../config/database';
import { formatMinorUnits, toMinorUnits } from '../../shared/utils/money';
import {
  DiscountType,
  InvoiceDetail,
  InvoiceLifecycleStatus,
  InvoiceLineItem,
  InvoiceListFilter,
  InvoicePaymentEntry,
  InvoiceRecord,
  PaymentEntryType,
  PaymentMethod,
  PaymentStatus,
} from './invoices.types';

interface DbInvoiceRow {
  id: string;
  invoice_number: string;
  visit_id: string | null;
  visit_code: string | null;
  appointment_id: string | null;
  appointment_code: string | null;
  doctor_id: string;
  doctor_name: string;
  doctor_code: string | null;
  doctor_qualification: string | null;
  patient_id: string;
  patient_code: string;
  patient_name: string;
  patient_phone: string | null;
  visit_date: Date;
  invoice_date: Date;
  due_date: Date | null;
  currency_code: string;
  subtotal_amount: string;
  discount_type: DiscountType | null;
  discount_value: string;
  discount_amount: string;
  tax_rate: string | null;
  tax_amount: string;
  total_amount: string;
  paid_amount: string;
  refunded_amount: string;
  balance_amount: string;
  invoice_status: InvoiceLifecycleStatus;
  payment_status: PaymentStatus;
  notes: string | null;
  voided_at: Date | null;
  voided_by: string | null;
  void_reason: string | null;
  issued_at: Date;
  created_at: Date;
  updated_at: Date;
}

function mapInvoice(row: DbInvoiceRow): InvoiceRecord {
  const totalP = toMinorUnits(row.total_amount);
  const paidP = toMinorUnits(row.paid_amount);
  const refundedP = toMinorUnits(row.refunded_amount);
  const netPaidP = paidP - refundedP;
  const outstandingP =
    row.invoice_status === 'VOID' || row.payment_status === 'CANCELLED'
      ? 0
      : Math.max(0, totalP - netPaidP);

  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    visitId: row.visit_id,
    visitCode: row.visit_code,
    appointmentId: row.appointment_id,
    appointmentCode: row.appointment_code,
    doctorId: row.doctor_id,
    doctorName: row.doctor_name,
    doctorCode: row.doctor_code,
    doctorQualification: row.doctor_qualification,
    patientId: row.patient_id,
    patientCode: row.patient_code,
    patientName: row.patient_name,
    patientPhone: row.patient_phone,
    visitDate: row.visit_date.toISOString().slice(0, 10),
    invoiceDate: row.invoice_date.toISOString().slice(0, 10),
    dueDate: row.due_date ? row.due_date.toISOString().slice(0, 10) : null,
    currencyCode: row.currency_code.trim(),
    subtotalAmount: Number(row.subtotal_amount).toFixed(2),
    discountType: row.discount_type,
    discountValue: Number(row.discount_value).toFixed(2),
    discountAmount: Number(row.discount_amount).toFixed(2),
    taxRate: row.tax_rate !== null ? Number(row.tax_rate).toFixed(2) : null,
    taxAmount: Number(row.tax_amount).toFixed(2),
    totalAmount: Number(row.total_amount).toFixed(2),
    paidAmount: Number(row.paid_amount).toFixed(2),
    refundedAmount: Number(row.refunded_amount).toFixed(2),
    balanceAmount: formatMinorUnits(outstandingP),
    outstandingAmount: formatMinorUnits(outstandingP),
    status: row.invoice_status,
    paymentStatus: row.payment_status,
    notes: row.notes,
    voidedAt: row.voided_at ? row.voided_at.toISOString() : null,
    voidedBy: row.voided_by,
    voidReason: row.void_reason,
    issuedAt: row.issued_at.toISOString(),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

const INVOICE_SELECT = `
  SELECT i.id, i.invoice_number,
         i.visit_id, v.visit_code,
         i.appointment_id, a.appointment_code,
         i.doctor_id, u.full_name AS doctor_name, dp.doctor_code, dp.qualification AS doctor_qualification,
         i.patient_id, p.patient_code, p.full_name AS patient_name, p.phone AS patient_phone,
         i.visit_date, i.invoice_date, i.due_date, i.currency_code,
         i.subtotal_amount::text, i.discount_type, i.discount_value::text, i.discount_amount::text,
         i.tax_rate::text, i.tax_amount::text, i.total_amount::text,
         i.paid_amount::text, i.refunded_amount::text, i.balance_amount::text,
         i.invoice_status, i.payment_status, i.notes,
         i.voided_at, i.voided_by, i.void_reason,
         i.issued_at, i.created_at, i.updated_at
  FROM invoices i
  JOIN users u ON u.id = i.doctor_id
  LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
  JOIN patients p ON p.id = i.patient_id
  LEFT JOIN visits v ON v.id = i.visit_id
  LEFT JOIN appointments a ON a.id = i.appointment_id
`;

const SORT_COLUMNS: Record<NonNullable<InvoiceListFilter['sortBy']>, string> = {
  issued_at: 'i.issued_at',
  invoice_date: 'i.invoice_date',
  total_amount: 'i.total_amount',
  invoice_number: 'i.invoice_number',
};

export class InvoicesRepository {
  async list(filter: InvoiceListFilter): Promise<{ items: InvoiceRecord[]; total: number }> {
    const where: string[] = [];
    const params: unknown[] = [];

    const effectiveDoctorId = filter.scopedDoctorId ?? filter.doctorId;
    if (effectiveDoctorId) {
      params.push(effectiveDoctorId);
      where.push(`i.doctor_id = $${params.length}::uuid`);
    }
    if (filter.status) {
      params.push(filter.status);
      where.push(`i.invoice_status = $${params.length}`);
    }
    if (filter.paymentStatus) {
      params.push(filter.paymentStatus);
      where.push(`i.payment_status = $${params.length}`);
    }
    if (filter.startDate) {
      params.push(filter.startDate);
      where.push(`i.invoice_date >= $${params.length}::date`);
    }
    if (filter.endDate) {
      params.push(filter.endDate);
      where.push(`i.invoice_date <= $${params.length}::date`);
    }
    if (filter.search) {
      params.push(`%${filter.search}%`);
      where.push(
        `(i.invoice_number ILIKE $${params.length} OR COALESCE(v.visit_code, '') ILIKE $${params.length} OR COALESCE(a.appointment_code, '') ILIKE $${params.length} OR p.full_name ILIKE $${params.length} OR p.patient_code ILIKE $${params.length})`,
      );
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const offset = (filter.page - 1) * filter.limit;
    const sortCol = SORT_COLUMNS[filter.sortBy ?? 'issued_at'];
    const sortDir = filter.sortOrder === 'asc' ? 'ASC' : 'DESC';

    const [itemsRes, countRes] = await Promise.all([
      pool.query<DbInvoiceRow>(
        `${INVOICE_SELECT}
         ${whereSql}
         ORDER BY ${sortCol} ${sortDir}, i.created_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, filter.limit, offset],
      ),
      pool.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total
         FROM invoices i
         JOIN patients p ON p.id = i.patient_id
         LEFT JOIN visits v ON v.id = i.visit_id
         LEFT JOIN appointments a ON a.id = i.appointment_id
         ${whereSql}`,
        params,
      ),
    ]);

    return {
      items: itemsRes.rows.map(mapInvoice),
      total: Number(countRes.rows[0]?.total ?? 0),
    };
  }

  async findById(invoiceId: string, client?: PoolClient, forUpdate = false): Promise<InvoiceRecord | null> {
    const db = client ?? pool;
    const lockSql = forUpdate ? 'FOR UPDATE OF i' : '';
    const { rows } = await db.query<DbInvoiceRow>(
      `${INVOICE_SELECT}
       WHERE i.id = $1::uuid
       LIMIT 1
       ${lockSql}`,
      [invoiceId],
    );
    return rows[0] ? mapInvoice(rows[0]) : null;
  }

  async findPaymentsByInvoiceId(
    invoiceId: string,
    client?: PoolClient,
  ): Promise<InvoicePaymentEntry[]> {
    const db = client ?? pool;
    const paymentsRes = await db.query<{
      id: string;
      payment_number: string;
      entry_type: PaymentEntryType;
      amount: string;
      payment_method: PaymentMethod;
      reference_number: string | null;
      paid_at: Date;
      notes: string | null;
      received_by: string | null;
      received_by_name: string | null;
    }>(
      `SELECT py.id, py.payment_number, py.entry_type, py.amount::text, py.payment_method,
              py.reference_number, py.paid_at, py.notes, py.received_by, ru.full_name AS received_by_name
       FROM payments py
       LEFT JOIN users ru ON ru.id = COALESCE(py.received_by, py.created_by)
       WHERE py.invoice_id = $1::uuid
       ORDER BY py.paid_at DESC, py.created_at DESC`,
      [invoiceId],
    );

    return paymentsRes.rows.map((r) => ({
      id: r.id,
      paymentNumber: r.payment_number,
      entryType: r.entry_type,
      amount: Number(r.amount).toFixed(2),
      paymentMethod: r.payment_method,
      referenceNumber: r.reference_number,
      paidAt: r.paid_at.toISOString(),
      notes: r.notes,
      receivedBy: r.received_by,
      receivedByName: r.received_by_name,
    }));
  }

  async findDetailById(invoiceId: string, client?: PoolClient): Promise<InvoiceDetail | null> {
    const db = client ?? pool;
    const invoice = await this.findById(invoiceId, client);
    if (!invoice) return null;

    const itemsRes = await db.query<{
      id: string;
      service_id: string | null;
      service_code: string | null;
      description: string;
      quantity: string;
      unit_price: string;
      line_subtotal: string;
      discount_amount: string;
      tax_rate: string | null;
      tax_amount: string;
      line_total: string;
      sort_order: number;
    }>(
      `SELECT li.id, li.service_id, s.service_code, li.description, li.quantity::text,
              li.unit_price::text, li.line_subtotal::text, li.discount_amount::text,
              li.tax_rate::text, li.tax_amount::text, li.line_total::text, li.sort_order
       FROM invoice_line_items li
       LEFT JOIN services s ON s.id = li.service_id
       WHERE li.invoice_id = $1::uuid
       ORDER BY li.sort_order ASC`,
      [invoiceId],
    );

    const payments = await this.findPaymentsByInvoiceId(invoiceId, client);

    const lineItems: InvoiceLineItem[] = itemsRes.rows.map((r) => ({
      id: r.id,
      serviceId: r.service_id,
      serviceCode: r.service_code,
      description: r.description,
      quantity: Number(r.quantity),
      unitPrice: Number(r.unit_price).toFixed(2),
      lineSubtotal: Number(r.line_subtotal).toFixed(2),
      discountAmount: Number(r.discount_amount).toFixed(2),
      taxRate: r.tax_rate !== null ? Number(r.tax_rate).toFixed(2) : null,
      taxAmount: Number(r.tax_amount).toFixed(2),
      lineTotal: Number(r.line_total).toFixed(2),
      sortOrder: r.sort_order,
    }));

    return { ...invoice, lineItems, payments };
  }

  async generateNextInvoiceNumber(client: PoolClient): Promise<string> {
    const { rows } = await client.query<{ invoice_number: string }>(
      `SELECT 'INV-' || TO_CHAR(NOW() AT TIME ZONE 'Asia/Kolkata', 'YYYY') || '-' ||
              LPAD(nextval('invoice_number_seq')::text, 6, '0') AS invoice_number`,
    );
    return rows[0]!.invoice_number;
  }

  async generateNextPaymentNumber(client: PoolClient): Promise<string> {
    const { rows } = await client.query<{ payment_number: string }>(
      `SELECT 'PAY-' || TO_CHAR(NOW() AT TIME ZONE 'Asia/Kolkata', 'YYYY') || '-' ||
              LPAD(nextval('payment_number_seq')::text, 6, '0') AS payment_number`,
    );
    return rows[0]!.payment_number;
  }

  async findAppointmentForBilling(
    appointmentId: string,
    client: PoolClient,
  ): Promise<{
    id: string;
    patientId: string;
    doctorId: string;
    appointmentDate: string;
    status: string;
    visitId: string | null;
  } | null> {
    const { rows } = await client.query<{
      id: string;
      patient_id: string;
      doctor_id: string;
      appointment_date: Date;
      status: string;
      visit_id: string | null;
    }>(
      `SELECT a.id, a.patient_id, a.doctor_id, a.appointment_date, a.status, v.id AS visit_id
       FROM appointments a
       LEFT JOIN visits v ON v.appointment_id = a.id
       WHERE a.id = $1::uuid
       LIMIT 1`,
      [appointmentId],
    );
    return rows[0]
      ? {
          id: rows[0].id,
          patientId: rows[0].patient_id,
          doctorId: rows[0].doctor_id,
          appointmentDate: rows[0].appointment_date.toISOString().slice(0, 10),
          status: rows[0].status,
          visitId: rows[0].visit_id,
        }
      : null;
  }

  async findVisitForBilling(
    visitId: string,
    client: PoolClient,
  ): Promise<{
    id: string;
    appointmentId: string;
    patientId: string;
    doctorId: string;
    visitDate: string;
    status: string;
  } | null> {
    const { rows } = await client.query<{
      id: string;
      appointment_id: string;
      patient_id: string;
      doctor_id: string;
      appointment_date: Date;
      status: string;
    }>(
      `SELECT v.id, v.appointment_id, v.patient_id, v.doctor_id, a.appointment_date, v.status
       FROM visits v
       JOIN appointments a ON a.id = v.appointment_id
       WHERE v.id = $1::uuid
       LIMIT 1`,
      [visitId],
    );
    return rows[0]
      ? {
          id: rows[0].id,
          appointmentId: rows[0].appointment_id,
          patientId: rows[0].patient_id,
          doctorId: rows[0].doctor_id,
          visitDate: rows[0].appointment_date.toISOString().slice(0, 10),
          status: rows[0].status,
        }
      : null;
  }

  async findActiveInvoiceForAppointment(
    appointmentId: string,
    client: PoolClient,
  ): Promise<string | null> {
    const { rows } = await client.query<{ id: string }>(
      `SELECT id FROM invoices
       WHERE appointment_id = $1::uuid
         AND invoice_status <> 'VOID'
         AND payment_status <> 'CANCELLED'
       LIMIT 1`,
      [appointmentId],
    );
    return rows[0]?.id ?? null;
  }

  async findActiveInvoiceForVisit(visitId: string, client: PoolClient): Promise<string | null> {
    const { rows } = await client.query<{ id: string }>(
      `SELECT id FROM invoices
       WHERE visit_id = $1::uuid
         AND invoice_status <> 'VOID'
         AND payment_status <> 'CANCELLED'
       LIMIT 1`,
      [visitId],
    );
    return rows[0]?.id ?? null;
  }

  async findPatientForBilling(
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

  async createInvoice(
    input: {
      invoiceNumber: string;
      visitId: string | null;
      appointmentId: string | null;
      doctorId: string;
      patientId: string;
      visitDate: string;
      invoiceDate: string;
      dueDate: string | null;
      currencyCode: string;
      subtotalAmount: string;
      discountType: DiscountType | null;
      discountValue: string;
      discountAmount: string;
      taxRate: string | null;
      taxAmount: string;
      totalAmount: string;
      paidAmount: string;
      balanceAmount: string;
      status: InvoiceLifecycleStatus;
      paymentStatus: PaymentStatus;
      notes: string | null;
      actorId: string;
    },
    client: PoolClient,
  ): Promise<string> {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO invoices (
        invoice_number, visit_id, appointment_id, doctor_id, patient_id,
        visit_date, invoice_date, due_date, currency_code,
        subtotal_amount, discount_type, discount_value, discount_amount,
        tax_rate, tax_amount, total_amount,
        paid_amount, refunded_amount, balance_amount,
        invoice_status, payment_status, notes, created_by, updated_by
      ) VALUES (
        $1, $2::uuid, $3::uuid, $4::uuid, $5::uuid,
        $6::date, $7::date, $8::date, $9,
        $10::numeric, $11, $12::numeric, $13::numeric,
        $14::numeric, $15::numeric, $16::numeric,
        $17::numeric, 0.00, $18::numeric,
        $19, $20, $21, $22::uuid, $22::uuid
      ) RETURNING id`,
      [
        input.invoiceNumber,
        input.visitId,
        input.appointmentId,
        input.doctorId,
        input.patientId,
        input.visitDate,
        input.invoiceDate,
        input.dueDate,
        input.currencyCode,
        input.subtotalAmount,
        input.discountType,
        input.discountValue,
        input.discountAmount,
        input.taxRate,
        input.taxAmount,
        input.totalAmount,
        input.paidAmount,
        input.balanceAmount,
        input.status,
        input.paymentStatus,
        input.notes,
        input.actorId,
      ],
    );
    return rows[0]!.id;
  }

  async updateDraftInvoice(
    invoiceId: string,
    input: {
      invoiceDate?: string;
      dueDate?: string | null;
      currencyCode?: string;
      subtotalAmount: string;
      discountType: DiscountType | null;
      discountValue: string;
      discountAmount: string;
      taxRate: string | null;
      taxAmount: string;
      totalAmount: string;
      balanceAmount: string;
      notes?: string | null;
      actorId: string;
    },
    client: PoolClient,
  ): Promise<void> {
    await client.query(
      `UPDATE invoices
       SET invoice_date = COALESCE($2::date, invoice_date),
           due_date = $3::date,
           currency_code = COALESCE($4, currency_code),
           subtotal_amount = $5::numeric,
           discount_type = $6,
           discount_value = $7::numeric,
           discount_amount = $8::numeric,
           tax_rate = $9::numeric,
           tax_amount = $10::numeric,
           total_amount = $11::numeric,
           balance_amount = $12::numeric,
           notes = $13,
           updated_by = $14::uuid,
           updated_at = now()
       WHERE id = $1::uuid`,
      [
        invoiceId,
        input.invoiceDate ?? null,
        input.dueDate ?? null,
        input.currencyCode ?? null,
        input.subtotalAmount,
        input.discountType,
        input.discountValue,
        input.discountAmount,
        input.taxRate,
        input.taxAmount,
        input.totalAmount,
        input.balanceAmount,
        input.notes ?? null,
        input.actorId,
      ],
    );
  }

  async replaceLineItems(
    invoiceId: string,
    items: Array<{
      serviceId?: string | null;
      description: string;
      quantity: string;
      unitPrice: string;
      lineSubtotal: string;
      discountAmount: string;
      taxRate: string | null;
      taxAmount: string;
      lineTotal: string;
      sortOrder: number;
    }>,
    client: PoolClient,
  ): Promise<void> {
    await client.query(`DELETE FROM invoice_line_items WHERE invoice_id = $1::uuid`, [invoiceId]);
    for (const item of items) {
      await this.insertLineItem({ invoiceId, ...item }, client);
    }
  }

  async insertLineItem(
    input: {
      invoiceId: string;
      serviceId?: string | null;
      description: string;
      quantity: string;
      unitPrice: string;
      lineSubtotal: string;
      discountAmount: string;
      taxRate: string | null;
      taxAmount: string;
      lineTotal: string;
      sortOrder: number;
    },
    client: PoolClient,
  ): Promise<void> {
    await client.query(
      `INSERT INTO invoice_line_items (
        invoice_id, service_id, description, quantity, unit_price, line_subtotal,
        discount_amount, tax_rate, tax_amount, line_total, sort_order
      ) VALUES ($1::uuid, $2::uuid, $3, $4::numeric, $5::numeric, $6::numeric, $7::numeric, $8::numeric, $9::numeric, $10::numeric, $11)`,
      [
        input.invoiceId,
        input.serviceId ?? null,
        input.description,
        input.quantity,
        input.unitPrice,
        input.lineSubtotal,
        input.discountAmount,
        input.taxRate,
        input.taxAmount,
        input.lineTotal,
        input.sortOrder,
      ],
    );
  }

  async insertPaymentEntry(
    input: {
      paymentNumber: string;
      invoiceId: string;
      doctorId: string;
      patientId: string;
      entryType: PaymentEntryType;
      amount: string;
      paymentMethod: PaymentMethod;
      paidAt?: string;
      referenceNumber: string | null;
      notes: string | null;
      actorId: string;
    },
    client: PoolClient,
  ): Promise<string> {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO payments (
        payment_number, invoice_id, doctor_id, patient_id, entry_type, amount,
        payment_method, reference_number, paid_at, notes, received_by, created_by
      ) VALUES (
        $1, $2::uuid, $3::uuid, $4::uuid, $5, $6::numeric,
        $7, $8, COALESCE($9::timestamptz, now()), $10, $11::uuid, $11::uuid
      ) RETURNING id`,
      [
        input.paymentNumber,
        input.invoiceId,
        input.doctorId,
        input.patientId,
        input.entryType,
        input.amount,
        input.paymentMethod,
        input.referenceNumber,
        input.paidAt ?? null,
        input.notes,
        input.actorId,
      ],
    );
    return rows[0]!.id;
  }

  async issueDraftInvoice(
    invoiceId: string,
    status: InvoiceLifecycleStatus,
    paymentStatus: PaymentStatus,
    actorId: string,
    client: PoolClient,
  ): Promise<void> {
    await client.query(
      `UPDATE invoices
       SET invoice_status = $2,
           payment_status = $3,
           issued_at = now(),
           updated_by = $4::uuid,
           updated_at = now()
       WHERE id = $1::uuid`,
      [invoiceId, status, paymentStatus, actorId],
    );
  }

  async markVoidInvoice(
    invoiceId: string,
    voidReason: string,
    actorId: string,
    client: PoolClient,
  ): Promise<void> {
    await client.query(
      `UPDATE invoices
       SET invoice_status = 'VOID',
           payment_status = 'CANCELLED',
           balance_amount = 0.00,
           voided_at = now(),
           voided_by = $2::uuid,
           void_reason = $3,
           updated_by = $2::uuid,
           updated_at = now()
       WHERE id = $1::uuid`,
      [invoiceId, actorId, voidReason],
    );
  }

  async updatePaymentTotals(
    invoiceId: string,
    paidAmount: string,
    refundedAmount: string,
    balanceAmount: string,
    status: InvoiceLifecycleStatus,
    paymentStatus: PaymentStatus,
    actorId: string,
    client: PoolClient,
  ): Promise<void> {
    await client.query(
      `UPDATE invoices
       SET paid_amount = $2::numeric,
           refunded_amount = $3::numeric,
           balance_amount = $4::numeric,
           invoice_status = $5,
           payment_status = $6,
           updated_by = $7::uuid,
           updated_at = now()
       WHERE id = $1::uuid`,
      [invoiceId, paidAmount, refundedAmount, balanceAmount, status, paymentStatus, actorId],
    );
  }
}

export const invoicesRepository = new InvoicesRepository();
