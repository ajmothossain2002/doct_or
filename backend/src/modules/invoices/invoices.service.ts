import { PoolClient } from 'pg';
import { withTransaction } from '../../config/database';
import { env } from '../../config/env';
import { AppError } from '../../shared/errors/AppError';
import {
  computeInvoiceTotals,
  formatMinorUnits,
  formatQuantity,
  parseScaledDecimal,
} from '../../shared/utils/money';
import { buildInvoicePdfBuffer } from '../../shared/utils/pdf';
import { auditService } from '../audit/audit.service';
import { RequestMeta } from '../auth/auth.types';
import { servicesRepository } from '../services/services.repository';
import { visitsRepository } from '../visits/visits.repository';
import { invoicesRepository } from './invoices.repository';
import {
  DiscountType,
  InvoiceLifecycleStatus,
  InvoiceListFilter,
  PaymentEntryType,
  PaymentMethod,
  PaymentStatus,
} from './invoices.types';

function deriveStatuses(
  isDraft: boolean,
  isVoid: boolean,
  totalP: bigint,
  paidP: bigint,
  refundedP: bigint,
): { status: InvoiceLifecycleStatus; paymentStatus: PaymentStatus; balanceP: bigint } {
  if (isVoid) {
    return { status: 'VOID', paymentStatus: 'CANCELLED', balanceP: 0n };
  }
  if (isDraft) {
    return { status: 'DRAFT', paymentStatus: 'UNPAID', balanceP: totalP };
  }

  const netPaidP = paidP - refundedP;
  const balanceP = totalP > netPaidP ? totalP - netPaidP : 0n;

  if (netPaidP <= 0n && refundedP > 0n) {
    return { status: 'ISSUED', paymentStatus: 'REFUNDED', balanceP: totalP };
  }
  if (netPaidP <= 0n) {
    return { status: 'ISSUED', paymentStatus: 'UNPAID', balanceP: totalP };
  }
  if (netPaidP >= totalP) {
    return { status: 'PAID', paymentStatus: 'PAID', balanceP: 0n };
  }
  return { status: 'PARTIALLY_PAID', paymentStatus: 'PARTIAL', balanceP };
}

function getTodayIST(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: env.APP_TIMEZONE || 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function formatIstTimestamp(iso: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: env.APP_TIMEZONE || 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(new Date(iso));
}

function computeTotalsOrThrow(input: {
  lineItems: Array<{
    description: string;
    quantity: number;
    unitPrice: number;
    discountAmount?: number;
    taxRate?: number | null;
  }>;
  discountType?: DiscountType | null;
  discountValue?: number;
  discountAmount?: number;
  taxRate?: number | null;
  taxAmount?: number;
}) {
  try {
    return computeInvoiceTotals(input);
  } catch (err) {
    throw new AppError(400, 'INVALID_INVOICE_CALCULATION', (err as Error).message);
  }
}

interface RawInvoiceLineInput {
  serviceId?: string | null;
  description?: string;
  quantity: number;
  unitPrice?: number;
  discountAmount?: number;
  taxRate?: number | null;
}

async function resolveLineItemsWithServices(
  rawItems: RawInvoiceLineInput[],
  invoiceDoctorId: string,
  hasGlobalAccess: boolean,
  client: PoolClient,
) {
  const serviceIds: Array<string | null> = [];
  const normalized: Array<{
    description: string;
    quantity: number;
    unitPrice: number;
    discountAmount?: number;
    taxRate?: number | null;
  }> = [];

  for (const raw of rawItems) {
    if (raw.serviceId) {
      const svc = await servicesRepository.findById(raw.serviceId, client);
      if (!svc || svc.isDeleted || !svc.isActive) {
        throw new AppError(
          400,
          'INVALID_SERVICE',
          'Selected service does not exist or is no longer active.',
        );
      }
      if (!hasGlobalAccess && svc.doctorId !== null && svc.doctorId !== invoiceDoctorId) {
        throw new AppError(
          403,
          'OWNERSHIP_FORBIDDEN',
          'You are not authorized to bill another doctor’s service.',
        );
      }
      const desc = raw.description?.trim();
      serviceIds.push(svc.id);
      normalized.push({
        description: desc && desc.length >= 2 ? desc : svc.name,
        quantity: raw.quantity,
        unitPrice: raw.unitPrice !== undefined ? raw.unitPrice : Number(svc.pricePerDay),
        discountAmount: raw.discountAmount,
        taxRate: raw.taxRate,
      });
    } else {
      const desc = raw.description?.trim() ?? '';
      if (desc.length < 2) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Line item description is required.');
      }
      if (raw.unitPrice === undefined) {
        throw new AppError(400, 'VALIDATION_ERROR', 'Line item unit price is required.');
      }
      serviceIds.push(null);
      normalized.push({
        description: desc,
        quantity: raw.quantity,
        unitPrice: raw.unitPrice,
        discountAmount: raw.discountAmount,
        taxRate: raw.taxRate,
      });
    }
  }

  return { normalized, serviceIds };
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
      throw new AppError(
        403,
        'OWNERSHIP_FORBIDDEN',
        'You are not authorized to access this invoice.',
      );
    }
    return detail;
  }

  async getInvoicePayments(invoiceId: string, actorId: string, hasGlobalAccess: boolean) {
    const existing = await invoicesRepository.findById(invoiceId);
    if (!existing) {
      throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found.');
    }
    if (!hasGlobalAccess && existing.doctorId !== actorId) {
      throw new AppError(
        403,
        'OWNERSHIP_FORBIDDEN',
        'You are not authorized to view payments for this invoice.',
      );
    }
    return invoicesRepository.findPaymentsByInvoiceId(invoiceId);
  }

  async createInvoice(
    input: {
      visitId?: string | null;
      appointmentId?: string | null;
      patientId?: string;
      doctorId?: string;
      visitDate?: string;
      invoiceDate?: string;
      dueDate?: string | null;
      currencyCode?: string;
      discountType?: DiscountType | null;
      discountValue?: number;
      discountAmount: number;
      taxRate?: number | null;
      taxAmount: number;
      status: 'DRAFT' | 'ISSUED';
      notes?: string | null;
      lineItems: RawInvoiceLineInput[];
      initialPayment?: {
        amount: number;
        paymentMethod: PaymentMethod;
        referenceNumber?: string | null;
        notes?: string | null;
      } | null;
    },
    actorId: string,
    hasGlobalAccess: boolean,
    canIssue: boolean,
    meta: RequestMeta,
  ) {
    if (input.status === 'ISSUED' && !canIssue) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'Missing permission to issue invoices. Save as DRAFT or request invoices.issue permission.',
      );
    }
    if (input.status === 'DRAFT' && input.initialPayment) {
      throw new AppError(
        400,
        'INVALID_DRAFT_PAYMENT',
        'Cannot record an initial payment on a DRAFT invoice. Issue the invoice first.',
      );
    }

    const invoiceDate = input.invoiceDate ?? getTodayIST();
    const dueDate = input.dueDate ?? null;
    if (dueDate && dueDate < invoiceDate) {
      throw new AppError(400, 'INVALID_DUE_DATE', 'Due date cannot be earlier than invoice date.');
    }

    return withTransaction(async (client) => {
      let doctorId: string;
      let patientId: string;
      let visitDate: string;
      let visitId = input.visitId ?? null;
      let appointmentId = input.appointmentId ?? null;

      if (visitId) {
        const visit = await invoicesRepository.findVisitForBilling(visitId, client);
        if (!visit) {
          throw new AppError(404, 'VISIT_NOT_FOUND', 'Referenced visit not found.');
        }
        if (!hasGlobalAccess && visit.doctorId !== actorId) {
          throw new AppError(
            403,
            'OWNERSHIP_FORBIDDEN',
            'You are not authorized to generate an invoice for another doctor’s visit.',
          );
        }
        const dupVisitInv = await invoicesRepository.findActiveInvoiceForVisit(visitId, client);
        if (dupVisitInv) {
          throw new AppError(
            409,
            'INVOICE_ALREADY_EXISTS',
            'An active or draft invoice already exists for this visit.',
          );
        }
        const dupApptInv = await invoicesRepository.findActiveInvoiceForAppointment(
          visit.appointmentId,
          client,
        );
        if (dupApptInv) {
          throw new AppError(
            409,
            'INVOICE_ALREADY_EXISTS',
            'An active invoice already exists for this appointment.',
          );
        }
        appointmentId = visit.appointmentId;
        doctorId = visit.doctorId;
        patientId = visit.patientId;
        visitDate = input.visitDate ?? visit.visitDate;
      } else if (appointmentId) {
        const appt = await invoicesRepository.findAppointmentForBilling(appointmentId, client);
        if (!appt) {
          throw new AppError(404, 'APPOINTMENT_NOT_FOUND', 'Referenced appointment not found.');
        }
        if (appt.status === 'CANCELLED') {
          throw new AppError(
            400,
            'APPOINTMENT_CANCELLED',
            'Cannot generate an invoice for a cancelled appointment.',
          );
        }
        if (appt.status !== 'COMPLETED') {
          throw new AppError(
            400,
            'APPOINTMENT_NOT_COMPLETED',
            'Appointment must be completed before generating an invoice.',
          );
        }
        if (!hasGlobalAccess && appt.doctorId !== actorId) {
          throw new AppError(
            403,
            'OWNERSHIP_FORBIDDEN',
            'You are not authorized to generate an invoice for this appointment.',
          );
        }
        const dupApptInv = await invoicesRepository.findActiveInvoiceForAppointment(
          appointmentId,
          client,
        );
        if (dupApptInv) {
          throw new AppError(
            409,
            'INVOICE_ALREADY_EXISTS',
            'An active invoice already exists for this appointment.',
          );
        }
        if (appt.visitId) {
          visitId = appt.visitId;
        } else {
          const ensured = await visitsRepository.ensureVisitForCompletedAppointment(
            {
              appointmentId,
              patientId: appt.patientId,
              doctorId: appt.doctorId,
              actorId,
            },
            client,
          );
          visitId = ensured.visit.id;
        }
        const dupVisitInv = await invoicesRepository.findActiveInvoiceForVisit(visitId, client);
        if (dupVisitInv) {
          throw new AppError(
            409,
            'INVOICE_ALREADY_EXISTS',
            'An active invoice already exists for this visit.',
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
            'A visitId, appointmentId, or patientId is required.',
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
        visitDate = input.visitDate ?? getTodayIST();
      }

      const resolvedLines = await resolveLineItemsWithServices(
        input.lineItems,
        doctorId,
        hasGlobalAccess,
        client,
      );

      const totals = computeTotalsOrThrow({
        lineItems: resolvedLines.normalized,
        discountType: input.discountType ?? null,
        discountValue: input.discountValue,
        discountAmount: input.discountAmount,
        taxRate: input.taxRate ?? null,
        taxAmount: input.taxAmount,
      });

      const initialPayP = input.initialPayment
        ? parseScaledDecimal(input.initialPayment.amount, 2)
        : 0n;

      if (initialPayP > totals.totalPaise) {
        throw new AppError(
          400,
          'PAYMENT_EXCEEDS_TOTAL',
          'Initial payment cannot exceed invoice total.',
        );
      }

      const isDraft = input.status === 'DRAFT';
      const statuses = deriveStatuses(isDraft, false, totals.totalPaise, initialPayP, 0n);
      const invoiceNumber = await invoicesRepository.generateNextInvoiceNumber(client);

      const discountTypeToStore: DiscountType | null =
        input.discountType ?? (totals.discountPaise > 0n ? 'FIXED' : null);
      const discountValueToStore =
        input.discountType && input.discountValue !== undefined
          ? Number(input.discountValue).toFixed(2)
          : totals.discountStr;

      const invoiceId = await invoicesRepository.createInvoice(
        {
          invoiceNumber,
          visitId,
          appointmentId,
          doctorId,
          patientId,
          visitDate,
          invoiceDate,
          dueDate,
          currencyCode: input.currencyCode ?? env.PRACTICE_DEFAULT_CURRENCY ?? 'INR',
          subtotalAmount: totals.subtotalStr,
          discountType: discountTypeToStore,
          discountValue: discountValueToStore,
          discountAmount: totals.discountStr,
          taxRate:
            input.taxRate !== undefined && input.taxRate !== null
              ? Number(input.taxRate).toFixed(4)
              : null,
          taxAmount: totals.taxStr,
          totalAmount: totals.totalStr,
          paidAmount: formatMinorUnits(initialPayP),
          balanceAmount: formatMinorUnits(statuses.balanceP),
          status: statuses.status,
          paymentStatus: statuses.paymentStatus,
          notes: input.notes ?? null,
          actorId,
        },
        client,
      );

      for (const item of totals.items) {
        await invoicesRepository.insertLineItem(
          {
            invoiceId,
            serviceId: resolvedLines.serviceIds[item.sortOrder] ?? null,
            description: item.description,
            quantity: item.quantityStr,
            unitPrice: item.unitPriceStr,
            lineSubtotal: item.lineSubtotalStr,
            discountAmount: item.discountAmountStr,
            taxRate: item.taxRateStr,
            taxAmount: item.taxAmountStr,
            lineTotal: item.lineTotalStr,
            sortOrder: item.sortOrder,
          },
          client,
        );
      }

      if (input.initialPayment && initialPayP > 0n) {
        const paymentNumber = await invoicesRepository.generateNextPaymentNumber(client);
        await invoicesRepository.insertPaymentEntry(
          {
            paymentNumber,
            invoiceId,
            doctorId,
            patientId,
            entryType: 'PAYMENT',
            amount: formatMinorUnits(initialPayP),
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
        action: isDraft ? 'INVOICE_DRAFT_CREATED' : 'INVOICE_ISSUED',
        module: 'invoices',
        entityType: 'invoice',
        entityId: invoiceId,
        newValues: {
          invoiceNumber: detail!.invoiceNumber,
          visitId: detail!.visitId,
          appointmentId: detail!.appointmentId,
          patientId: detail!.patientId,
          doctorId: detail!.doctorId,
          status: detail!.status,
          totalAmount: detail!.totalAmount,
          currencyCode: detail!.currencyCode,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return detail!;
    });
  }

  async updateDraftInvoice(
    invoiceId: string,
    input: {
      invoiceDate?: string;
      dueDate?: string | null;
      currencyCode?: string;
      discountType?: DiscountType | null;
      discountValue?: number;
      discountAmount?: number;
      taxRate?: number | null;
      taxAmount?: number;
      notes?: string | null;
      lineItems?: RawInvoiceLineInput[];
    },
    actorId: string,
    hasGlobalAccess: boolean,
    meta: RequestMeta,
  ) {
    return withTransaction(async (client) => {
      const locked = await invoicesRepository.findById(invoiceId, client, true);
      if (!locked) {
        throw new AppError(404, 'INVOICE_NOT_FOUND', 'Invoice not found.');
      }
      if (!hasGlobalAccess && locked.doctorId !== actorId) {
        throw new AppError(
          403,
          'OWNERSHIP_FORBIDDEN',
          'You are not authorized to modify this invoice.',
        );
      }
      if (locked.status !== 'DRAFT') {
        throw new AppError(
          409,
          'INVOICE_IMMUTABLE',
          `Only DRAFT invoices can be edited. Current status is ${locked.status}. Use void-and-reissue for corrections.`,
        );
      }

      const existing = await invoicesRepository.findDetailById(invoiceId, client);
      const nextInvoiceDate = input.invoiceDate ?? existing!.invoiceDate;
      const nextDueDate = input.dueDate !== undefined ? input.dueDate : existing!.dueDate;
      if (nextDueDate && nextDueDate < nextInvoiceDate) {
        throw new AppError(400, 'INVALID_DUE_DATE', 'Due date cannot be earlier than invoice date.');
      }

      const rawNextItems: RawInvoiceLineInput[] =
        input.lineItems ??
        existing!.lineItems.map((it) => ({
          serviceId: it.serviceId,
          description: it.description,
          quantity: it.quantity,
          unitPrice: Number(it.unitPrice),
          discountAmount: Number(it.discountAmount),
          taxRate: it.taxRate ? Number(it.taxRate) : null,
        }));

      const resolvedDraftLines = await resolveLineItemsWithServices(
        rawNextItems,
        locked.doctorId,
        hasGlobalAccess,
        client,
      );

      const nextDiscountType =
        input.discountType !== undefined ? input.discountType : existing!.discountType;
      const nextDiscountValue =
        input.discountValue !== undefined ? input.discountValue : Number(existing!.discountValue);
      const nextDiscountAmount =
        input.discountAmount !== undefined ? input.discountAmount : Number(existing!.discountAmount);
      const nextTaxRate =
        input.taxRate !== undefined
          ? input.taxRate
          : existing!.taxRate
            ? Number(existing!.taxRate)
            : null;
      const nextTaxAmount =
        input.taxAmount !== undefined ? input.taxAmount : Number(existing!.taxAmount);

      const totals = computeTotalsOrThrow({
        lineItems: resolvedDraftLines.normalized,
        discountType: nextDiscountType,
        discountValue: nextDiscountValue,
        discountAmount: nextDiscountAmount,
        taxRate: nextTaxRate,
        taxAmount: nextTaxAmount,
      });

      const discountTypeToStore: DiscountType | null =
        nextDiscountType ?? (totals.discountPaise > 0n ? 'FIXED' : null);

      await invoicesRepository.updateDraftInvoice(
        invoiceId,
        {
          invoiceDate: nextInvoiceDate,
          dueDate: nextDueDate,
          currencyCode: input.currencyCode ?? existing!.currencyCode,
          subtotalAmount: totals.subtotalStr,
          discountType: discountTypeToStore,
          discountValue:
            discountTypeToStore === 'PERCENT'
              ? Number(nextDiscountValue).toFixed(2)
              : totals.discountStr,
          discountAmount: totals.discountStr,
          taxRate: nextTaxRate !== null ? Number(nextTaxRate).toFixed(4) : null,
          taxAmount: totals.taxStr,
          totalAmount: totals.totalStr,
          balanceAmount: totals.totalStr,
          notes: input.notes !== undefined ? input.notes : existing!.notes,
          actorId,
        },
        client,
      );

      await invoicesRepository.replaceLineItems(
        invoiceId,
        totals.items.map((item) => ({
          serviceId: resolvedDraftLines.serviceIds[item.sortOrder] ?? null,
          description: item.description,
          quantity: item.quantityStr,
          unitPrice: item.unitPriceStr,
          lineSubtotal: item.lineSubtotalStr,
          discountAmount: item.discountAmountStr,
          taxRate: item.taxRateStr,
          taxAmount: item.taxAmountStr,
          lineTotal: item.lineTotalStr,
          sortOrder: item.sortOrder,
        })),
        client,
      );

      const updated = await invoicesRepository.findDetailById(invoiceId, client);

      await auditService.record({
        userId: actorId,
        action: 'INVOICE_DRAFT_UPDATED',
        module: 'invoices',
        entityType: 'invoice',
        entityId: invoiceId,
        oldValues: {
          subtotalAmount: existing!.subtotalAmount,
          discountAmount: existing!.discountAmount,
          taxAmount: existing!.taxAmount,
          totalAmount: existing!.totalAmount,
        },
        newValues: {
          subtotalAmount: updated!.subtotalAmount,
          discountAmount: updated!.discountAmount,
          taxAmount: updated!.taxAmount,
          totalAmount: updated!.totalAmount,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return updated!;
    });
  }

  async issueInvoice(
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
          'You are not authorized to issue this invoice.',
        );
      }
      if (existing.status === 'VOID') {
        throw new AppError(409, 'INVOICE_VOIDED', 'Cannot issue a voided invoice.');
      }
      if (existing.status !== 'DRAFT') {
        throw new AppError(409, 'INVOICE_ALREADY_ISSUED', 'Invoice has already been issued.');
      }

      const totalP = parseScaledDecimal(existing.totalAmount, 2);
      const next = deriveStatuses(false, false, totalP, 0n, 0n);

      await invoicesRepository.issueDraftInvoice(
        invoiceId,
        next.status,
        next.paymentStatus,
        actorId,
        client,
      );

      const updated = await invoicesRepository.findDetailById(invoiceId, client);

      await auditService.record({
        userId: actorId,
        action: 'INVOICE_ISSUED',
        module: 'invoices',
        entityType: 'invoice',
        entityId: invoiceId,
        oldValues: { status: existing.status, paymentStatus: existing.paymentStatus },
        newValues: {
          invoiceNumber: updated!.invoiceNumber,
          status: updated!.status,
          paymentStatus: updated!.paymentStatus,
          totalAmount: updated!.totalAmount,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return updated!;
    });
  }

  async recordPayment(
    invoiceId: string,
    input: {
      entryType: PaymentEntryType;
      amount: number;
      paymentMethod: PaymentMethod;
      paymentDate?: string;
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

      if (existing.status === 'DRAFT') {
        throw new AppError(
          409,
          'INVOICE_NOT_ISSUED',
          'Issue the invoice before recording payments.',
        );
      }

      if (existing.status === 'VOID' || existing.paymentStatus === 'CANCELLED') {
        throw new AppError(
          400,
          'INVOICE_VOIDED',
          'Cannot record payment or refund on a voided invoice.',
        );
      }

      const amountP = parseScaledDecimal(input.amount, 2);
      const totalP = parseScaledDecimal(existing.totalAmount, 2);
      let paidP = parseScaledDecimal(existing.paidAmount, 2);
      let refundedP = parseScaledDecimal(existing.refundedAmount, 2);
      const netPaidP = paidP - refundedP;

      if (input.entryType === 'PAYMENT') {
        const outstandingP = totalP > netPaidP ? totalP - netPaidP : 0n;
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

      const next = deriveStatuses(false, false, totalP, paidP, refundedP);
      const paymentNumber = await invoicesRepository.generateNextPaymentNumber(client);

      await invoicesRepository.insertPaymentEntry(
        {
          paymentNumber,
          invoiceId,
          doctorId: existing.doctorId,
          patientId: existing.patientId,
          entryType: input.entryType,
          amount: formatMinorUnits(amountP),
          paymentMethod: input.paymentMethod,
          paidAt: input.paymentDate,
          referenceNumber: input.referenceNumber ?? null,
          notes: input.notes ?? null,
          actorId,
        },
        client,
      );

      await invoicesRepository.updatePaymentTotals(
        invoiceId,
        formatMinorUnits(paidP),
        formatMinorUnits(refundedP),
        formatMinorUnits(next.balanceP),
        next.status,
        next.paymentStatus,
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
          balanceAmount: existing.balanceAmount,
          status: existing.status,
          paymentStatus: existing.paymentStatus,
        },
        newValues: {
          paymentNumber,
          entryType: input.entryType,
          amount: formatMinorUnits(amountP),
          paymentMethod: input.paymentMethod,
          paidAmount: updated?.paidAmount,
          refundedAmount: updated?.refundedAmount,
          balanceAmount: updated?.balanceAmount,
          status: updated?.status,
          paymentStatus: updated?.paymentStatus,
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return updated!;
    });
  }

  async voidInvoice(
    invoiceId: string,
    voidReason: string,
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
          'You are not authorized to void this invoice.',
        );
      }

      if (existing.status === 'VOID' || existing.paymentStatus === 'CANCELLED') {
        throw new AppError(409, 'ALREADY_VOIDED', 'Invoice is already voided.');
      }

      const netPaidP =
        parseScaledDecimal(existing.paidAmount, 2) - parseScaledDecimal(existing.refundedAmount, 2);
      if (netPaidP > 0n) {
        throw new AppError(
          409,
          'REFUND_REQUIRED_BEFORE_VOID',
          'Record a full refund before voiding an invoice with collected payments.',
        );
      }

      await invoicesRepository.markVoidInvoice(invoiceId, voidReason.trim(), actorId, client);

      const updated = await invoicesRepository.findDetailById(invoiceId, client);

      await auditService.record({
        userId: actorId,
        action: 'INVOICE_VOIDED',
        module: 'invoices',
        entityType: 'invoice',
        entityId: invoiceId,
        oldValues: {
          status: existing.status,
          paymentStatus: existing.paymentStatus,
          balanceAmount: existing.balanceAmount,
        },
        newValues: {
          status: 'VOID',
          paymentStatus: 'CANCELLED',
          voidReason: voidReason.trim(),
        },
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        client,
      });

      return updated!;
    });
  }

  async generateInvoicePdf(invoiceId: string, actorId: string, hasGlobalAccess: boolean) {
    const detail = await this.getInvoiceDetail(invoiceId, actorId, hasGlobalAccess);
    if (detail.status === 'DRAFT') {
      throw new AppError(
        409,
        'INVOICE_NOT_ISSUED',
        'Issue the invoice before downloading the official PDF.',
      );
    }

    const buffer = buildInvoicePdfBuffer({
      practiceName: env.PRACTICE_NAME || 'Doctor ERP',
      practiceAddress: env.PRACTICE_ADDRESS || null,
      practicePhone: env.PRACTICE_PHONE || null,
      paymentInstructions: env.PRACTICE_PAYMENT_INSTRUCTIONS || null,
      invoiceNumber: detail.invoiceNumber,
      invoiceDate: detail.invoiceDate,
      dueDate: detail.dueDate,
      visitDate: detail.visitDate,
      visitCode: detail.visitCode,
      issuedAtIst: formatIstTimestamp(detail.issuedAt),
      currencyCode: detail.currencyCode,
      status: detail.status,
      paymentStatus: detail.paymentStatus,
      doctorName: detail.doctorName,
      doctorCode: detail.doctorCode,
      doctorQualification: detail.doctorQualification,
      patientName: detail.patientName,
      patientCode: detail.patientCode,
      patientPhone: detail.patientPhone,
      lineItems: detail.lineItems.map((it) => ({
        description: it.description,
        quantity: formatQuantity(it.quantity),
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
      voidReason: detail.voidReason,
    });

    return {
      invoiceNumber: detail.invoiceNumber,
      buffer,
    };
  }
}

export const invoicesService = new InvoicesService();
