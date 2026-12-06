import { PoolClient } from 'pg';
import { pool } from '../../config/database';
import {
  InvoiceDetail,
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
  appointment_id: string | null;
  doctor_id: string;
  doctor_name: string;
  doctor_code: string | null;
  patient_id: string;
  patient_code: string;
  patient_name: string;
  patient_phone: string | null;
  visit_date: Date;
  subtotal_amount: string;
  discount_amount: string;
  tax_amount: string;
  total_amount: string;
  paid_amount: string;
  refunded_amount: string;
  payment_status: PaymentStatus;
  notes: string | null;
  issued_at: Date;
  created_at: Date;
  updated_at: Date;
}

function toPaise(val: string | number): number {
  return Math.round(Number(val) * 100);
}

function formatPaise(paise: number): string {
  return (paise / 100).toFixed(2);
}

function mapInvoice(row: DbInvoiceRow): InvoiceRecord {
  const totalP = toPaise(row.total_amount);
  const paidP = toPaise(row.paid_amount);
  const refundedP = toPaise(row.refunded_amount);
  const netPaidP = paidP - refundedP;
  const outstandingP = row.payment_status === 'CANCELLED' ? 0 : Math.max(0, totalP - netPaidP);

  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    appointmentId: row.appointment_id,
    doctorId: row.doctor_id,
    doctorName: row.doctor_name,
    doctorCode: row.doctor_code,
    patientId: row.patient_id,
    patientCode: row.patient_code,
    patientName: row.patient_name,
    patientPhone: row.patient_phone,
    visitDate: row.visit_date.toISOString().slice(0, 10),
    subtotalAmount: Number(row.subtotal_amount).toFixed(2),
    discountAmount: Number(row.discount_amount).toFixed(2),
    taxAmount: Number(row.tax_amount).toFixed(2),
    totalAmount: Number(row.total_amount).toFixed(2),
    paidAmount: Number(row.paid_amount).toFixed(2),
    refundedAmount: Number(row.refunded_amount).toFixed(2),
    outstandingAmount: formatPaise(outstandingP),
    paymentStatus: row.payment_status,
    notes: row.notes,
    issuedAt: row.issued_at.toISOString(),
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

const INVOICE_SELECT = `
  SELECT i.id, i.invoice_number, i.appointment_id,
         i.doctor_id, u.full_name AS doctor_name, dp.doctor_code,
         i.patient_id, p.patient_code, p.full_name AS patient_name, p.phone AS patient_phone,
         i.visit_date, i.subtotal_amount::text, i.discount_amount::text, i.tax_amount::text,
         i.total_amount::text, i.paid_amount::text, i.refunded_amount::text,
         i.payment_status, i.notes, i.issued_at, i.created_at, i.updated_at
  FROM invoices i
  JOIN users u ON u.id = i.doctor_id
  LEFT JOIN doctor_profiles dp ON dp.user_id = u.id
  JOIN patients p ON p.id = i.patient_id
`;

export class InvoicesRepository {
  async list(filter: InvoiceListFilter): Promise<{ items: InvoiceRecord[]; total: number }> {
    const where: string[] = [];
    const params: unknown[] = [];

    const effectiveDoctorId = filter.scopedDoctorId ?? filter.doctorId;
    if (effectiveDoctorId) {
      params.push(effectiveDoctorId);
      where.push(`i.doctor_id = $${params.length}::uuid`);
    }
    if (filter.paymentStatus) {
      params.push(filter.paymentStatus);
      where.push(`i.payment_status = $${params.length}`);
    }
    if (filter.startDate) {
      params.push(filter.startDate);
      where.push(`i.visit_date >= $${params.length}::date`);
    }
    if (filter.endDate) {
      params.push(filter.endDate);
      where.push(`i.visit_date <= $${params.length}::date`);
    }
    if (filter.search) {
      params.push(`%${filter.search}%`);
      where.push(
        `(i.invoice_number ILIKE $${params.length} OR p.full_name ILIKE $${params.length} OR p.patient_code ILIKE $${params.length})`,
      );
    }

    const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
    const offset = (filter.page - 1) * filter.limit;

    const [itemsRes, countRes] = await Promise.all([
      pool.query<DbInvoiceRow>(
        `${INVOICE_SELECT}
         ${whereSql}
         ORDER BY i.issued_at DESC, i.created_at DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, filter.limit, offset],
      ),
      pool.query<{ total: string }>(
        `SELECT COUNT(*)::text AS total
         FROM invoices i
         JOIN patients p ON p.id = i.patient_id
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

  async findDetailById(invoiceId: string, client?: PoolClient): Promise<InvoiceDetail | null> {
    const db = client ?? pool;
    const invoice = await this.findById(invoiceId, client);
    if (!invoice) return null;

    const itemsRes = await db.query<{
      id: string;
      description: string;
      quantity: number;
      unit_price: string;
      line_total: string;
      sort_order: number;
    }>(
      `SELECT id, description, quantity, unit_price::text, line_total::text, sort_order
       FROM invoice_line_items
       WHERE invoice_id = $1::uuid
       ORDER BY sort_order ASC`,
      [invoiceId],
    );

    const paymentsRes = await db.query<{
      id: string;
      entry_type: PaymentEntryType;
      amount: string;
      payment_method: PaymentMethod;
      reference_number: string | null;
      paid_at: Date;
      notes: string | null;
    }>(
      `SELECT id, entry_type, amount::text, payment_method, reference_number, paid_at, notes
       FROM payments
       WHERE invoice_id = $1::uuid
       ORDER BY paid_at DESC, created_at DESC`,
      [invoiceId],
    );

    const lineItems: InvoiceLineItem[] = itemsRes.rows.map((r) => ({
      id: r.id,
      description: r.description,
      quantity: r.quantity,
      unitPrice: Number(r.unit_price).toFixed(2),
      lineTotal: Number(r.line_total).toFixed(2),
      sortOrder: r.sort_order,
    }));

    const payments: InvoicePaymentEntry[] = paymentsRes.rows.map((r) => ({
      id: r.id,
      entryType: r.entry_type,
      amount: Number(r.amount).toFixed(2),
      paymentMethod: r.payment_method,
      referenceNumber: r.reference_number,
      paidAt: r.paid_at.toISOString(),
      notes: r.notes,
    }));

    return { ...invoice, lineItems, payments };
  }

  async generateNextInvoiceNumber(client: PoolClient): Promise<string> {
    const { rows } = await client.query<{ next_num: string }>(
      "SELECT nextval('invoice_number_seq')::text AS next_num",
    );
    const num = Number(rows[0]!.next_num);
    return `INV-${String(num).padStart(4, '0')}`;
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
  } | null> {
    const { rows } = await client.query<{
      id: string;
      patient_id: string;
      doctor_id: string;
      appointment_date: Date;
      status: string;
    }>(
      `SELECT id, patient_id, doctor_id, appointment_date, status
       FROM appointments
       WHERE id = $1::uuid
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
        }
      : null;
  }

  async findActiveInvoiceForAppointment(
    appointmentId: string,
    client: PoolClient,
  ): Promise<string | null> {
    const { rows } = await client.query<{ id: string }>(
      `SELECT id FROM invoices
       WHERE appointment_id = $1::uuid AND payment_status <> 'CANCELLED'
       LIMIT 1`,
      [appointmentId],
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
      appointmentId: string | null;
      doctorId: string;
      patientId: string;
      visitDate: string;
      subtotalAmount: string;
      discountAmount: string;
      taxAmount: string;
      totalAmount: string;
      paidAmount: string;
      paymentStatus: PaymentStatus;
      notes: string | null;
      actorId: string;
    },
    client: PoolClient,
  ): Promise<string> {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO invoices (
        invoice_number, appointment_id, doctor_id, patient_id, visit_date,
        subtotal_amount, discount_amount, tax_amount, total_amount,
        paid_amount, refunded_amount, payment_status, notes, created_by, updated_by
      ) VALUES (
        $1, $2::uuid, $3::uuid, $4::uuid, $5::date,
        $6::numeric, $7::numeric, $8::numeric, $9::numeric,
        $10::numeric, 0.00, $11, $12, $13::uuid, $13::uuid
      ) RETURNING id`,
      [
        input.invoiceNumber,
        input.appointmentId,
        input.doctorId,
        input.patientId,
        input.visitDate,
        input.subtotalAmount,
        input.discountAmount,
        input.taxAmount,
        input.totalAmount,
        input.paidAmount,
        input.paymentStatus,
        input.notes,
        input.actorId,
      ],
    );
    return rows[0]!.id;
  }

  async insertLineItem(
    input: {
      invoiceId: string;
      description: string;
      quantity: number;
      unitPrice: string;
      lineTotal: string;
      sortOrder: number;
    },
    client: PoolClient,
  ): Promise<void> {
    await client.query(
      `INSERT INTO invoice_line_items (
        invoice_id, description, quantity, unit_price, line_total, sort_order
      ) VALUES ($1::uuid, $2, $3, $4::numeric, $5::numeric, $6)`,
      [
        input.invoiceId,
        input.description,
        input.quantity,
        input.unitPrice,
        input.lineTotal,
        input.sortOrder,
      ],
    );
  }

  async insertPaymentEntry(
    input: {
      invoiceId: string;
      doctorId: string;
      patientId: string;
      entryType: PaymentEntryType;
      amount: string;
      paymentMethod: PaymentMethod;
      referenceNumber: string | null;
      notes: string | null;
      actorId: string;
    },
    client: PoolClient,
  ): Promise<string> {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO payments (
        invoice_id, doctor_id, patient_id, entry_type, amount,
        payment_method, reference_number, notes, created_by
      ) VALUES (
        $1::uuid, $2::uuid, $3::uuid, $4, $5::numeric,
        $6, $7, $8, $9::uuid
      ) RETURNING id`,
      [
        input.invoiceId,
        input.doctorId,
        input.patientId,
        input.entryType,
        input.amount,
        input.paymentMethod,
        input.referenceNumber,
        input.notes,
        input.actorId,
      ],
    );
    return rows[0]!.id;
  }

  async updatePaymentTotals(
    invoiceId: string,
    paidAmount: string,
    refundedAmount: string,
    paymentStatus: PaymentStatus,
    actorId: string,
    client: PoolClient,
  ): Promise<void> {
    await client.query(
      `UPDATE invoices
       SET paid_amount = $2::numeric,
           refunded_amount = $3::numeric,
           payment_status = $4,
           updated_by = $5::uuid,
           updated_at = now()
       WHERE id = $1::uuid`,
      [invoiceId, paidAmount, refundedAmount, paymentStatus, actorId],
    );
  }
}

export const invoicesRepository = new InvoicesRepository();
