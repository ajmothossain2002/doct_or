import { api } from '../../shared/services/api';
import type {
  ApiResponse,
  InvoiceDetailRecord,
  InvoiceRecord,
  PaginationMeta,
  PaymentEntryType,
  PaymentMethod,
  PaymentStatus,
} from '../../shared/types/api';

export async function listInvoicesApi(params: {
  page: number;
  limit: number;
  search?: string;
  paymentStatus?: PaymentStatus | '';
  doctorId?: string;
}) {
  const { data } = await api.get<ApiResponse<InvoiceRecord[], PaginationMeta>>('/invoices', {
    params: {
      page: params.page,
      limit: params.limit,
      search: params.search || undefined,
      paymentStatus: params.paymentStatus || undefined,
      doctorId: params.doctorId || undefined,
    },
  });
  return data;
}

export async function getInvoiceDetailApi(id: string) {
  const { data } = await api.get<ApiResponse<InvoiceDetailRecord>>(`/invoices/${id}`);
  return data.data;
}

export async function createInvoiceApi(payload: {
  appointmentId?: string | null;
  patientId?: string;
  visitDate?: string;
  discountAmount: number;
  taxAmount: number;
  notes?: string | null;
  lineItems: Array<{ description: string; quantity: number; unitPrice: number }>;
  initialPayment?: {
    amount: number;
    paymentMethod: PaymentMethod;
    referenceNumber?: string | null;
  } | null;
}) {
  const { data } = await api.post<ApiResponse<InvoiceDetailRecord>>('/invoices', payload);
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

export async function cancelInvoiceApi(invoiceId: string) {
  const { data } = await api.post<ApiResponse<InvoiceDetailRecord>>(`/invoices/${invoiceId}/cancel`);
  return data.data;
}

export async function downloadInvoicePdfApi(invoiceId: string, invoiceNumber: string) {
  const res = await api.get<Blob>(`/invoices/${invoiceId}/pdf`, {
    responseType: 'blob',
  });
  const blobUrl = URL.createObjectURL(res.data);
  const anchor = document.createElement('a');
  anchor.href = blobUrl;
  anchor.download = `${invoiceNumber}.pdf`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(blobUrl);
}
