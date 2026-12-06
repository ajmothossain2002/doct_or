export type PaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID' | 'REFUNDED' | 'CANCELLED';
export type PaymentMethod = 'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER' | 'OTHER';
export type PaymentEntryType = 'PAYMENT' | 'REFUND';

export interface InvoiceLineItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  sortOrder: number;
}

export interface InvoicePaymentEntry {
  id: string;
  entryType: PaymentEntryType;
  amount: string;
  paymentMethod: PaymentMethod;
  referenceNumber: string | null;
  paidAt: string;
  notes: string | null;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  appointmentId: string | null;
  doctorId: string;
  doctorName: string;
  doctorCode: string | null;
  patientId: string;
  patientCode: string;
  patientName: string;
  patientPhone: string | null;
  visitDate: string;
  subtotalAmount: string;
  discountAmount: string;
  taxAmount: string;
  totalAmount: string;
  paidAmount: string;
  refundedAmount: string;
  outstandingAmount: string;
  paymentStatus: PaymentStatus;
  notes: string | null;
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
  paymentStatus?: PaymentStatus;
  startDate?: string;
  endDate?: string;
  doctorId?: string;
  scopedDoctorId: string | null;
}
