export type InvoiceLifecycleStatus = 'DRAFT' | 'ISSUED' | 'PARTIALLY_PAID' | 'PAID' | 'VOID';
export type PaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID' | 'REFUNDED' | 'CANCELLED';
export type PaymentMethod = 'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER' | 'OTHER';
export type PaymentEntryType = 'PAYMENT' | 'REFUND';
export type DiscountType = 'FIXED' | 'PERCENT';

export interface InvoiceLineItem {
  id: string;
  serviceId: string | null;
  serviceCode: string | null;
  description: string;
  quantity: number;
  unitPrice: string;
  lineSubtotal: string;
  discountAmount: string;
  taxRate: string | null;
  taxAmount: string;
  lineTotal: string;
  sortOrder: number;
}

export interface InvoicePaymentEntry {
  id: string;
  paymentNumber: string;
  entryType: PaymentEntryType;
  amount: string;
  paymentMethod: PaymentMethod;
  referenceNumber: string | null;
  paidAt: string;
  notes: string | null;
  receivedBy: string | null;
  receivedByName: string | null;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  visitId: string | null;
  visitCode: string | null;
  appointmentId: string | null;
  appointmentCode: string | null;
  doctorId: string;
  doctorName: string;
  doctorCode: string | null;
  doctorQualification: string | null;
  patientId: string;
  patientCode: string;
  patientName: string;
  patientPhone: string | null;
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
  refundedAmount: string;
  balanceAmount: string;
  outstandingAmount: string;
  status: InvoiceLifecycleStatus;
  paymentStatus: PaymentStatus;
  notes: string | null;
  voidedAt: string | null;
  voidedBy: string | null;
  voidReason: string | null;
  issuedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceDetail extends InvoiceRecord {
  lineItems: InvoiceLineItem[];
  payments: InvoicePaymentEntry[];
}

export interface InvoiceListFilter {
  page: number;
  limit: number;
  search?: string;
  status?: InvoiceLifecycleStatus;
  paymentStatus?: PaymentStatus;
  startDate?: string;
  endDate?: string;
  doctorId?: string;
  sortBy?: 'issued_at' | 'invoice_date' | 'total_amount' | 'invoice_number';
  sortOrder?: 'asc' | 'desc';
  scopedDoctorId: string | null;
}
