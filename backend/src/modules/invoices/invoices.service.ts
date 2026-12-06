import { withTransaction } from '../../config/database';
import { AppError } from '../../shared/errors/AppError';
import { buildInvoicePdfBuffer } from '../../shared/utils/pdf';
import { auditService } from '../audit/audit.service';
import { RequestMeta } from '../auth/auth.types';
import { invoicesRepository } from './invoices.repository';
import {
  InvoiceListFilter,
  PaymentEntryType,
  PaymentMethod,
  PaymentStatus,
} from './invoices.types';

function toPaise(val: string | number): number {
  return Math.round(Number(val) * 100);
}

function formatPaise(paise: number): string {
  return (paise / 100).toFixed(2);
}

function computeStatus(totalP: number, paidP: number, refundedP: number): PaymentStatus {
  const netPaid = paidP - refundedP;
  if (netPaid <= 0 && refundedP > 0) return 'REFUNDED';
  if (netPaid <= 0) return 'UNPAID';
  if (netPaid >= totalP) return 'PAID';
  return 'PARTIAL';
}

function formatIstTimestamp(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(iso));
}

export class InvoicesService {
  async listInvoices(filter: InvoiceListFilter) {
    const { items, total } = await invoicesRepository.list(filter);
    return {
      items,
      meta: {
        page: filter.page,
        limit: filter.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / filter.limit)),
      },
    };
  }

  async getInvoiceDetail(invoiceId: string, actorId: string, hasGlobalAccess: boolean) {
    const detail = await invoicesRepository.findDetailById(invoiceId);
    if (!detail) {
      throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found.');
    }
    if (!hasGlobalAccess && detail.doctorId !== actorId) {
      throw new AppError(403, 'OWNERSHIP_FORBIDDEN', 'You are not authorized to access this invoice.');
    }
    return detail;
  }

  async createInvoice(
    input: {
      appointmentId?: string | null;
      patientId?: string;
      doctorId?: string;
      visitDate?: string;
      discountAmount: number;
      taxAmount: number;
      notes?: string | null;
      lineItems: Array<{ description: string; quantity: number; unitPrice: number }>;
      initialPayment?: {
        amount: number;
        paymentMethod: PaymentMethod;
        referenceNumber?: string | null;
        notes?: string | null;
      } | null;
    },
    actorId: string,
    hasGlobalAccess: boolean,
    meta: RequestMeta,
  ) {
    return withTransaction(async (client) => {
      let doctorId: string;
      let patientId: string;
      let visitDate: string;
      const appointmentId = input.appointmentId ?? null;

      if (appointmentId) {
        const appt = await invoicesRepository.findAppointmentForBilling(appointmentId, client);
        if (!appt) {
          throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Referenced appointment not found.');
        }
        if (appt.status === 'CANCELLED') {
          throw new AppError(400, 'APPOINTMENT_CANCELLED', 'Cannot generate an invoice for a cancelled appointment.');
        }
        if (!hasGlobalAccess && appt.doctorId !== actorId) {
          throw new AppError(
            403,
            'OWNERSHIP_FORBIDDEN',
            'You are not authorized to generate an invoice for this appointment.',
          );
        }
        const duplicateInvoiceId = await invoicesRepository.findActiveInvoiceForAppointment(
          appointmentId,
          client,
        );
        if (duplicateInvoiceId) {
          throw new AppError(
            409,
            'INVOICE_ALREADY_EXISTS',
            'An active invoice already exists for this appointment.',
          );
        }
        doctorId = appt.doctorId;
        patientId = appt.patientId;
        visitDate = input.visitDate ?? appt.appointmentDate;
      } else {
        if (!input.patientId) {
          throw new AppError(
            400,
            'PATIENT_REQUIRED',
            'Either an appointmentId or a patientId is required.',
          );
        }
        const patient = await invoicesRepository.findPatientForBilling(input.patientId, client);
        if (!patient) {
          throw new AppError(404, 'PATIENT_NOT_FOUND', 'Patient record not found.');
        }
        if (!hasGlobalAccess && patient.primaryDoctorId !== actorId) {
          throw new AppError(
            403,
            'OWNERSHIP_FORBIDDEN',
            'You are not authorized to bill another doctor’s patient.',
          );
        }
        doctorId = hasGlobalAccess ? input.doctorId ?? patient.primaryDoctorId : actorId;
        patientId = patient.id;
        visitDate = input.visitDate ?? new Date().toISOString().slice(0, 10);
      }

      const computedItems = input.lineItems.map((item, idx) => {
        const unitPaise = toPaise(item.unitPrice);
        const linePaise = unitPaise * item.quantity;
        return {
          description: item.description.trim(),
          quantity: item.quantity,
          unitPrice: formatPaise(unitPaise),
          lineTotal: formatPaise(linePaise),
          linePaise,
          sortOrder: idx,
        };
      });

      const subtotalP = computedItems.reduce((acc, it) => acc + it.linePaise, 0);
      const discountP = toPaise(input.discountAmount);
      const taxP = toPaise(input.taxAmount);

      if (discountP > subtotalP) {
        throw new AppError(400, 'INVALID_DISCOUNT', 'Discount cannot exceed invoice subtotal.');
      }

      const totalP = subtotalP - discountP + taxP;
      const initialPayP = input.initialPayment ? toPaise(input.initialPayment.amount) : 0;

      if (initialPayP > totalP) {
        throw new AppError(400, 'PAYMENT_EXCEEDS_TOTAL', 'Initial payment cannot exceed invoice total.');
      }

      const paymentStatus = computeStatus(totalP, initialPayP, 0);
      const invoiceNumber = await invoicesRepository.generateNextInvoiceNumber(client);

      const invoiceId = await invoicesRepository.createInvoice(
        {
          invoiceNumber,
          appointmentId,
          doctorId,
          patientId,
          visitDate,
          subtotalAmount: formatPaise(subtotalP),
          discountAmount: formatPaise(discountP),
          taxAmount: formatPaise(taxP),
          totalAmount: formatPaise(totalP),
          paidAmount: formatPaise(initialPayP),
          paymentStatus,
          notes: input.notes ?? null,
          actorId,
        },
        client,
      );

      for (const item of computedItems) {
        await invoicesRepository.insertLineItem(
          {
            invoiceId,
            description: item.description,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            lineTotal: item.lineTotal,
            sortOrder: item.sortOrder,
          },
          client,
        );
      }

      if (input.initialPayment && initialPayP > 0) {
        await invoicesRepository.insertPaymentEntry(
          {
            invoiceId,
            doctorId,
            patientId,
            entryType: 'PAYMENT',
            amount: formatPaise(initialPayP),
            paymentMethod: input.initialPayment.paymentMethod,
            referenceNumber: input.initialPayment.referenceNumber ?? null,
            notes: input.initialPayment.notes ?? null,
            actorId,
          },
          client,
        );
      }

      const detail = await invoicesRepository.findDetailById(invoiceId, client);

      await auditService.record({
        userId: actorId,
        action: 'INVOICE_CREATED',
        module: 'invoices',
        entityType: 'invoice',
        entityId: invoiceId,
        newValues: detail,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return detail!;
    });
  }

  async recordPayment(
    invoiceId: string,
    input: {
      entryType: PaymentEntryType;
      amount: number;
      paymentMethod: PaymentMethod;
      referenceNumber?: string | null;
      notes?: string | null;
    },
    actorId: string,
    hasGlobalAccess: boolean,
    meta: RequestMeta,
  ) {
    return withTransaction(async (client) => {
      const existing = await invoicesRepository.findById(invoiceId, client, true);
      if (!existing) {
        throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found.');
      }

      if (!hasGlobalAccess && existing.doctorId !== actorId) {
        throw new AppError(
          403,
          'OWNERSHIP_FORBIDDEN',
          'You are not authorized to record payments for this invoice.',
        );
      }

      if (existing.paymentStatus === 'CANCELLED') {
        throw new AppError(400, 'INVOICE_CANCELLED', 'Cannot record payment or refund on a cancelled invoice.');
      }

      const amountP = toPaise(input.amount);
      const totalP = toPaise(existing.totalAmount);
      let paidP = toPaise(existing.paidAmount);
      let refundedP = toPaise(existing.refundedAmount);
      const netPaidP = paidP - refundedP;

      if (input.entryType === 'PAYMENT') {
        const outstandingP = Math.max(0, totalP - netPaidP);
        if (amountP > outstandingP) {
          throw new AppError(
            400,
            'PAYMENT_EXCEEDS_OUTSTANDING',
            'Payment amount cannot exceed the outstanding invoice balance.',
          );
        }
        paidP += amountP;
      } else {
        if (amountP > netPaidP) {
          throw new AppError(
            400,
            'REFUND_EXCEEDS_PAID',
            'Refund amount cannot exceed the net paid amount.',
          );
        }
        refundedP += amountP;
      }

      const nextStatus = computeStatus(totalP, paidP, refundedP);

      await invoicesRepository.insertPaymentEntry(
        {
          invoiceId,
          doctorId: existing.doctorId,
          patientId: existing.patientId,
          entryType: input.entryType,
          amount: formatPaise(amountP),
          paymentMethod: input.paymentMethod,
          referenceNumber: input.referenceNumber ?? null,
          notes: input.notes ?? null,
          actorId,
        },
        client,
      );

      await invoicesRepository.updatePaymentTotals(
        invoiceId,
        formatPaise(paidP),
        formatPaise(refundedP),
        nextStatus,
        actorId,
        client,
      );

      const updated = await invoicesRepository.findDetailById(invoiceId, client);

      await auditService.record({
        userId: actorId,
        action: input.entryType === 'PAYMENT' ? 'PAYMENT_RECORDED' : 'REFUND_RECORDED',
        module: 'invoices',
        entityType: 'invoice',
        entityId: invoiceId,
        oldValues: {
          paidAmount: existing.paidAmount,
          refundedAmount: existing.refundedAmount,
          paymentStatus: existing.paymentStatus,
        },
        newValues: {
          entryType: input.entryType,
          amount: formatPaise(amountP),
          paymentMethod: input.paymentMethod,
          paidAmount: updated?.paidAmount,
          refundedAmount: updated?.refundedAmount,
          paymentStatus: updated?.paymentStatus,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return updated!;
    });
  }

  async cancelInvoice(
    invoiceId: string,
    actorId: string,
    hasGlobalAccess: boolean,
    meta: RequestMeta,
  ) {
    return withTransaction(async (client) => {
      const existing = await invoicesRepository.findById(invoiceId, client, true);
      if (!existing) {
        throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found.');
      }

      if (!hasGlobalAccess && existing.doctorId !== actorId) {
        throw new AppError(
          403,
          'OWNERSHIP_FORBIDDEN',
          'You are not authorized to cancel this invoice.',
        );
      }

      if (existing.paymentStatus === 'CANCELLED') {
        throw new AppError(400, 'ALREADY_CANCELLED', 'Invoice is already cancelled.');
      }

      const netPaidP = toPaise(existing.paidAmount) - toPaise(existing.refundedAmount);
      if (netPaidP > 0) {
        throw new AppError(
          409,
          'REFUND_REQUIRED_BEFORE_CANCEL',
          'Record a full refund before cancelling an invoice with net collected payments.',
        );
      }

      await invoicesRepository.updatePaymentTotals(
        invoiceId,
        existing.paidAmount,
        existing.refundedAmount,
        'CANCELLED',
        actorId,
        client,
      );

      const updated = await invoicesRepository.findDetailById(invoiceId, client);

      await auditService.record({
        userId: actorId,
        action: 'INVOICE_CANCELLED',
        module: 'invoices',
        entityType: 'invoice',
        entityId: invoiceId,
        oldValues: { paymentStatus: existing.paymentStatus },
        newValues: { paymentStatus: 'CANCELLED' },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return updated!;
    });
  }

  async generateInvoicePdf(invoiceId: string, actorId: string, hasGlobalAccess: boolean) {
    const detail = await this.getInvoiceDetail(invoiceId, actorId, hasGlobalAccess);
    const buffer = buildInvoicePdfBuffer({
      invoiceNumber: detail.invoiceNumber,
      visitDate: detail.visitDate,
      issuedAtIst: formatIstTimestamp(detail.issuedAt),
      paymentStatus: detail.paymentStatus,
      doctorName: detail.doctorName,
      doctorCode: detail.doctorCode,
      patientName: detail.patientName,
      patientCode: detail.patientCode,
      patientPhone: detail.patientPhone,
      lineItems: detail.lineItems.map((it) => ({
        description: it.description,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        lineTotal: it.lineTotal,
      })),
      subtotalAmount: detail.subtotalAmount,
      discountAmount: detail.discountAmount,
      taxAmount: detail.taxAmount,
      totalAmount: detail.totalAmount,
      paidAmount: detail.paidAmount,
      refundedAmount: detail.refundedAmount,
      outstandingAmount: detail.outstandingAmount,
      notes: detail.notes,
    });

    return {
      invoiceNumber: detail.invoiceNumber,
      buffer,
    };
  }
}

export const invoicesService = new InvoicesService();
