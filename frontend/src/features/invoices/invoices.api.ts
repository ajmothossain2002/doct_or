import { api } from '../../shared/services/api';
import type {
  ApiResponse,
  DiscountType,
  InvoiceDetailRecord,
  InvoiceLifecycleStatus,
  InvoicePaymentRecord,
  InvoiceRecord,
  PaginationMeta,
  PaymentEntryType,
  PaymentMethod,
  PaymentStatus,
} from '../../shared/types/api';

export interface InvoiceLineItemInput {
  serviceId?: string | null;
  description: string;
  quantity: number;
  unitPrice: number;
  discountAmount?: number;
  taxRate?: number | null;
}

export interface CreateInvoicePayload {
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
  discountAmount?: number;
  taxRate?: number | null;
  taxAmount?: number;
  status?: 'DRAFT' | 'ISSUED';
  notes?: string | null;
  lineItems: InvoiceLineItemInput[];
  initialPayment?: {
    amount: number;
    paymentMethod: PaymentMethod;
    referenceNumber?: string | null;
    notes?: string | null;
  } | null;
}

export async function listInvoicesApi(params: {
  page: number;
  limit: number;
  search?: string;
  status?: InvoiceLifecycleStatus | '';
  paymentStatus?: PaymentStatus | '';
  doctorId?: string;
  startDate?: string;
  endDate?: string;
  sortBy?: 'issued_at' | 'invoice_date' | 'total_amount' | 'invoice_number';
  sortOrder?: 'asc' | 'desc';
}) {
  const { data } = await api.get<ApiResponse<InvoiceRecord[], PaginationMeta>>('/invoices', {
    params: {
      page: params.page,
      limit: params.limit,
      search: params.search || undefined,
      status: params.status || undefined,
      paymentStatus: params.paymentStatus || undefined,
      doctorId: params.doctorId || undefined,
      startDate: params.startDate || undefined,
      endDate: params.endDate || undefined,
      sortBy: params.sortBy || undefined,
      sortOrder: params.sortOrder || undefined,
    },
  });
  return data;
}

export async function getInvoiceDetailApi(id: string) {
  const { data } = await api.get<ApiResponse<InvoiceDetailRecord>>(`/invoices/${id}`);
  return data.data;
}

export async function createInvoiceApi(payload: CreateInvoicePayload) {
  const { data } = await api.post<ApiResponse<InvoiceDetailRecord>>('/invoices', payload);
  return data.data;
}

export async function createVisitInvoiceApi(visitId: string, payload: CreateInvoicePayload) {
  const { data } = await api.post<ApiResponse<InvoiceDetailRecord>>(
    `/visits/${visitId}/invoices`,
    payload,
  );
  return data.data;
}

export async function updateDraftInvoiceApi(
  invoiceId: string,
  payload: Partial<CreateInvoicePayload>,
) {
  const { data } = await api.patch<ApiResponse<InvoiceDetailRecord>>(
    `/invoices/${invoiceId}`,
    payload,
  );
  return data.data;
}

export async function issueInvoiceApi(invoiceId: string) {
  const { data } = await api.post<ApiResponse<InvoiceDetailRecord>>(`/invoices/${invoiceId}/issue`);
  return data.data;
}

export async function voidInvoiceApi(invoiceId: string, voidReason: string) {
  const { data } = await api.post<ApiResponse<InvoiceDetailRecord>>(`/invoices/${invoiceId}/void`, {
    voidReason,
  });
  return data.data;
}

export async function cancelInvoiceApi(invoiceId: string, voidReason?: string) {
  const { data } = await api.post<ApiResponse<InvoiceDetailRecord>>(`/invoices/${invoiceId}/cancel`, {
    voidReason,
  });
  return data.data;
}

export async function listInvoicePaymentsApi(invoiceId: string) {
  const { data } = await api.get<ApiResponse<InvoicePaymentRecord[]>>(
    `/invoices/${invoiceId}/payments`,
  );
  return data.data;
}

export async function recordInvoicePaymentApi(
  invoiceId: string,
  payload: {
    entryType: PaymentEntryType;
    amount: number;
    paymentMethod: PaymentMethod;
    referenceNumber?: string | null;
    notes?: string | null;
  },
) {
  const { data } = await api.post<ApiResponse<InvoiceDetailRecord>>(
    `/invoices/${invoiceId}/payments`,
    payload,
  );
  return data.data;
}

export async function downloadInvoicePdfApi(invoiceId: string, invoiceNumber: string) {
  const res = await api.get<Blob>(`/invoices/${invoiceId}/pdf`, {
    responseType: 'blob',
  });
  const blobUrl = URL.createObjectURL(res.data);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = `invoice-${invoiceNumber}.pdf`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(blobUrl);
}
