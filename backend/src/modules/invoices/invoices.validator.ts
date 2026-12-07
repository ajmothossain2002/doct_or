import { z } from 'zod';
import { paginationQuerySchema, uuidSchema } from '../../shared/validators/common';

export const INVOICE_STATUSES = ['DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'VOID'] as const;
export const PAYMENT_STATUSES = ['UNPAID', 'PARTIAL', 'PAID', 'REFUNDED', 'CANCELLED'] as const;
export const PAYMENT_METHODS = ['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'OTHER'] as const;
export const PAYMENT_ENTRY_TYPES = ['PAYMENT', 'REFUND'] as const;
export const DISCOUNT_TYPES = ['FIXED', 'PERCENT'] as const;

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

const quantitySchema = z.coerce
  .number()
  .finite('Days must be a valid number')
  .positive('Days must be greater than zero')
  .max(10_000, 'Days exceeds maximum limit');

const taxRateSchema = z.coerce
  .number()
  .finite('Tax rate must be a valid number')
  .min(0, 'Tax rate cannot be negative')
  .max(100, 'Tax rate cannot exceed 100%');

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
  status: z.enum(INVOICE_STATUSES).optional(),
  paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
  startDate: dateOnlySchema.optional(),
  endDate: dateOnlySchema.optional(),
  doctorId: uuidSchema.optional(),
  sortBy: z
    .enum(['issued_at', 'invoice_date', 'total_amount', 'invoice_number'])
    .default('issued_at'),
  sortOrder: z.enum(['asc', 'desc']).default('desc'),
});

export const lineItemInputSchema = z
  .object({
    serviceId: uuidSchema.nullable().optional(),
    description: z.string().trim().max(255).optional(),
    quantity: quantitySchema.default(1),
    unitPrice: moneyAmountSchema.optional(),
    discountAmount: moneyAmountSchema.optional(),
    taxRate: taxRateSchema.nullable().optional(),
  })
  .superRefine((val, ctx) => {
    if (!val.serviceId) {
      if (!val.description || val.description.trim().length < 2) {
        ctx.addIssue({
          code: 'custom',
          path: ['description'],
          message: 'Line item description must be at least 2 characters.',
        });
      }
      if (val.unitPrice === undefined) {
        ctx.addIssue({
          code: 'custom',
          path: ['unitPrice'],
          message: 'Unit price is required when no catalog service is selected.',
        });
      }
    }
  });

export const createInvoiceSchema = z.object({
  appointmentId: uuidSchema.nullable().optional(),
  visitId: uuidSchema.nullable().optional(),
  patientId: uuidSchema.optional(),
  doctorId: uuidSchema.optional(),
  visitDate: dateOnlySchema.optional(),
  invoiceDate: dateOnlySchema.optional(),
  dueDate: dateOnlySchema.nullable().optional(),
  currencyCode: z
    .string()
    .trim()
    .length(3, 'Currency code must be 3 uppercase letters')
    .toUpperCase()
    .default('INR'),
  discountType: z.enum(DISCOUNT_TYPES).nullable().optional(),
  discountValue: moneyAmountSchema.optional(),
  discountAmount: moneyAmountSchema.default(0),
  taxRate: taxRateSchema.nullable().optional(),
  taxAmount: moneyAmountSchema.default(0),
  status: z.enum(['DRAFT', 'ISSUED']).default('ISSUED'),
  notes: optionalText(1500).optional(),
  lineItems: z
    .array(lineItemInputSchema)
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

export const updateDraftInvoiceSchema = z.object({
  invoiceDate: dateOnlySchema.optional(),
  dueDate: dateOnlySchema.nullable().optional(),
  currencyCode: z
    .string()
    .trim()
    .length(3, 'Currency code must be 3 uppercase letters')
    .toUpperCase()
    .optional(),
  discountType: z.enum(DISCOUNT_TYPES).nullable().optional(),
  discountValue: moneyAmountSchema.optional(),
  discountAmount: moneyAmountSchema.optional(),
  taxRate: taxRateSchema.nullable().optional(),
  taxAmount: moneyAmountSchema.optional(),
  notes: optionalText(1500).optional(),
  lineItems: z
    .array(lineItemInputSchema)
    .min(1, 'At least one invoice line item is required')
    .max(50)
    .optional(),
});

export const voidInvoiceSchema = z.object({
  voidReason: z
    .string()
    .trim()
    .min(3, 'Void reason must be at least 3 characters')
    .max(500),
});

export const recordPaymentSchema = z.object({
  entryType: z.enum(PAYMENT_ENTRY_TYPES).default('PAYMENT'),
  amount: positiveMoneySchema,
  paymentMethod: z.enum(PAYMENT_METHODS),
  paymentDate: z.string().datetime({ offset: true }).optional(),
  referenceNumber: optionalText(128).optional(),
  notes: optionalText(500).optional(),
});
