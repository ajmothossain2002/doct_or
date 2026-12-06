import { z } from 'zod';
import { paginationQuerySchema, uuidSchema } from '../../shared/validators/common';

export const PAYMENT_STATUSES = ['UNPAID', 'PARTIAL', 'PAID', 'REFUNDED', 'CANCELLED'] as const;
export const PAYMENT_METHODS = ['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'OTHER'] as const;
export const PAYMENT_ENTRY_TYPES = ['PAYMENT', 'REFUND'] as const;

const moneyAmountSchema = z.coerce
  .number()
  .finite('Amount must be a valid number')
  .min(0, 'Amount cannot be negative')
  .max(10_000_000, 'Amount exceeds maximum limit');

const positiveMoneySchema = z.coerce
  .number()
  .finite('Amount must be a valid number')
  .positive('Amount must be greater than zero')
  .max(10_000_000, 'Amount exceeds maximum limit');

const dateOnlySchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

const optionalText = (max: number) =>
  z
    .union([z.string().trim().max(max), z.null()])
    .transform((val) => (val && val.length > 0 ? val : null));

export const invoiceListQuerySchema = paginationQuerySchema.extend({
  search: z.string().trim().max(120).optional(),
  paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
  startDate: dateOnlySchema.optional(),
  endDate: dateOnlySchema.optional(),
  doctorId: uuidSchema.optional(),
});

export const createInvoiceSchema = z.object({
  appointmentId: uuidSchema.nullable().optional(),
  patientId: uuidSchema.optional(),
  doctorId: uuidSchema.optional(),
  visitDate: dateOnlySchema.optional(),
  discountAmount: moneyAmountSchema.default(0),
  taxAmount: moneyAmountSchema.default(0),
  notes: optionalText(1500).optional(),
  lineItems: z
    .array(
      z.object({
        description: z.string().trim().min(2, 'Line item description is required').max(255),
        quantity: z.coerce.number().int().min(1).max(1000).default(1),
        unitPrice: moneyAmountSchema,
      }),
    )
    .min(1, 'At least one invoice line item is required')
    .max(50),
  initialPayment: z
    .object({
      amount: positiveMoneySchema,
      paymentMethod: z.enum(PAYMENT_METHODS),
      referenceNumber: optionalText(128).optional(),
      notes: optionalText(500).optional(),
    })
    .nullable()
    .optional(),
});

export const recordPaymentSchema = z.object({
  entryType: z.enum(PAYMENT_ENTRY_TYPES).default('PAYMENT'),
  amount: positiveMoneySchema,
  paymentMethod: z.enum(PAYMENT_METHODS),
  referenceNumber: optionalText(128).optional(),
  notes: optionalText(500).optional(),
});
