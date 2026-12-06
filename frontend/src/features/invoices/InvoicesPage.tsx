import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  CreditCard,
  Download,
  Eye,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { EmptyState } from '../../shared/components/EmptyState';
import { ErrorState } from '../../shared/components/ErrorState';
import { LoadingState } from '../../shared/components/LoadingState';
import { Modal } from '../../shared/components/Modal';
import { StatusBadge } from '../../shared/components/StatusBadge';
import type {
  AppointmentRecord,
  InvoiceDetailRecord,
  InvoiceRecord,
  PaginationMeta,
  PatientRecord,
  PaymentEntryType,
  PaymentMethod,
  PaymentStatus,
  UserRecord,
} from '../../shared/types/api';
import { formatDateTimeIST, getApiErrorMessage } from '../../shared/utils/date';
import { hasPermission, useAuthStore } from '../auth/auth.store';
import { listAppointmentsApi } from '../calendar/calendar.api';
import { listAssignableDoctorsApi, listPatientsApi } from '../patients/patients.api';
import {
  cancelInvoiceApi,
  createInvoiceApi,
  downloadInvoicePdfApi,
  getInvoiceDetailApi,
  listInvoicesApi,
  recordInvoicePaymentApi,
} from './invoices.api';

interface DraftLineItem {
  description: string;
  quantity: number;
  unitPrice: string;
}

function statusVariant(status: PaymentStatus): 'emerald' | 'sky' | 'amber' | 'rose' | 'slate' {
  switch (status) {
    case 'PAID':
      return 'emerald';
    case 'PARTIAL':
      return 'amber';
    case 'UNPAID':
      return 'sky';
    case 'REFUNDED':
    case 'CANCELLED':
      return 'rose';
    default:
      return 'slate';
  }
}

export function InvoicesPage() {
  const { user } = useAuthStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const canCreate = hasPermission(user, 'invoices.create');
  const canDownload = hasPermission(user, 'invoices.download');
  const isAdminScope = hasPermission(user, 'users.view');

  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [doctors, setDoctors] = useState<UserRecord[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<PaymentStatus | ''>('');
  const [doctorFilter, setDoctorFilter] = useState('');
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [appointmentId, setAppointmentId] = useState('');
  const [patientId, setPatientId] = useState('');
  const [visitDate, setVisitDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [lineItems, setLineItems] = useState<DraftLineItem[]>([
    { description: 'Consultation Fee', quantity: 1, unitPrice: '500' },
  ]);
  const [discountAmount, setDiscountAmount] = useState('0');
  const [taxAmount, setTaxAmount] = useState('0');
  const [notes, setNotes] = useState('');
  const [collectNow, setCollectNow] = useState(false);
  const [initialAmount, setInitialAmount] = useState('');
  const [initialMethod, setInitialMethod] = useState<PaymentMethod>('CASH');
  const [initialRef, setInitialRef] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [detailModal, setDetailModal] = useState<InvoiceDetailRecord | null>(null);
  const [entryType, setEntryType] = useState<PaymentEntryType>('PAYMENT');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('CASH');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');
  const [recordingPay, setRecordingPay] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [invRes, patRes, apptRes, docs] = await Promise.all([
        listInvoicesApi({
          page,
          limit: 15,
          search: search.trim() || undefined,
          paymentStatus: statusFilter,
          doctorId: isAdminScope && doctorFilter ? doctorFilter : undefined,
        }),
        canCreate
          ? listPatientsApi({ page: 1, limit: 100 }).catch(() => ({ data: [] as PatientRecord[] }))
          : Promise.resolve({ data: [] as PatientRecord[] }),
        canCreate ? listAppointmentsApi({}).catch(() => []) : Promise.resolve([]),
        isAdminScope ? listAssignableDoctorsApi().catch(() => []) : Promise.resolve([]),
      ]);
      setInvoices(invRes.data);
      setMeta(invRes.meta);
      setPatients(patRes.data);
      setAppointments(apptRes.filter((a) => a.status !== 'CANCELLED'));
      setDoctors(docs);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to fetch invoices.'));
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, doctorFilter, canCreate, isAdminScope]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    const prefillApptId = searchParams.get('appointmentId');
    if (prefillApptId && canCreate && appointments.length > 0) {
      const match = appointments.find((a) => a.id === prefillApptId);
      if (match) {
        setAppointmentId(match.id);
        setPatientId(match.patientId);
        setVisitDate(match.appointmentDate);
        setCreateOpen(true);
        setSearchParams({}, { replace: true });
      }
    }
  }, [searchParams, setSearchParams, canCreate, appointments]);

  const draftTotals = useMemo(() => {
    const subtotal = lineItems.reduce(
      (sum, it) => sum + Math.max(0, Number(it.unitPrice) || 0) * Math.max(1, it.quantity || 1),
      0,
    );
    const discount = Math.max(0, Number(discountAmount) || 0);
    const tax = Math.max(0, Number(taxAmount) || 0);
    const total = Math.max(0, subtotal - discount + tax);
    return { subtotal, discount, tax, total };
  }, [lineItems, discountAmount, taxAmount]);

  const openCreate = () => {
    setAppointmentId('');
    setPatientId(patients[0]?.id ?? '');
    setVisitDate(new Date().toISOString().slice(0, 10));
    setLineItems([{ description: 'Consultation Fee', quantity: 1, unitPrice: '500' }]);
    setDiscountAmount('0');
    setTaxAmount('0');
    setNotes('');
    setCollectNow(false);
    setInitialAmount('');
    setInitialMethod('CASH');
    setInitialRef('');
    setCreateOpen(true);
  };

  const handleAppointmentPick = (id: string) => {
    setAppointmentId(id);
    const appt = appointments.find((a) => a.id === id);
    if (appt) {
      setPatientId(appt.patientId);
      setVisitDate(appt.appointmentDate);
    }
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await createInvoiceApi({
        appointmentId: appointmentId || null,
        patientId: appointmentId ? undefined : patientId,
        visitDate,
        discountAmount: Number(discountAmount) || 0,
        taxAmount: Number(taxAmount) || 0,
        notes: notes.trim() || null,
        lineItems: lineItems.map((it) => ({
          description: it.description.trim(),
          quantity: Number(it.quantity) || 1,
          unitPrice: Number(it.unitPrice) || 0,
        })),
        initialPayment:
          collectNow && Number(initialAmount) > 0
            ? {
                amount: Number(initialAmount),
                paymentMethod: initialMethod,
                referenceNumber: initialRef.trim() || null,
              }
            : null,
      });
      toast.success('Invoice generated successfully.');
      setCreateOpen(false);
      await loadData();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to generate invoice.'));
    } finally {
      setSubmitting(false);
    }
  };

  const openDetail = async (id: string) => {
    try {
      const detail = await getInvoiceDetailApi(id);
      setDetailModal(detail);
      setEntryType('PAYMENT');
      setPayAmount(Number(detail.outstandingAmount) > 0 ? detail.outstandingAmount : '');
      setPayRef('');
      setPayNotes('');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to load invoice details.'));
    }
  };

  const handleRecordPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!detailModal) return;
    setRecordingPay(true);
    try {
      const updated = await recordInvoicePaymentApi(detailModal.id, {
        entryType,
        amount: Number(payAmount),
        paymentMethod: payMethod,
        referenceNumber: payRef.trim() || null,
        notes: payNotes.trim() || null,
      });
      setDetailModal(updated);
      setPayAmount(Number(updated.outstandingAmount) > 0 ? updated.outstandingAmount : '');
      setPayRef('');
      setPayNotes('');
      toast.success(entryType === 'PAYMENT' ? 'Payment recorded.' : 'Refund recorded.');
      await loadData();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to record entry.'));
    } finally {
      setRecordingPay(false);
    }
  };

  const handleCancelInvoice = async () => {
    if (!detailModal) return;
    setRecordingPay(true);
    try {
      const updated = await cancelInvoiceApi(detailModal.id);
      setDetailModal(updated);
      toast.success('Invoice cancelled.');
      await loadData();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to cancel invoice.'));
    } finally {
      setRecordingPay(false);
    }
  };

  const handleDownloadPdf = async (inv: InvoiceRecord) => {
    try {
      await downloadInvoicePdfApi(inv.id, inv.invoiceNumber);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to download PDF.'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Invoices</h1>
          <p className="mt-1 text-sm text-slate-500">
            Generate visit invoices with custom consultation fees, record payments/refunds, and download PDFs.
          </p>
        </div>
        {canCreate ? (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-teal-700"
          >
            <Plus className="h-4 w-4" />
            Create Invoice
          </button>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by invoice number, patient name, or code..."
            className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-sm focus:border-teal-500 focus:outline-none"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as PaymentStatus | '');
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none"
        >
          <option value="">All Payment Statuses</option>
          <option value="UNPAID">UNPAID</option>
          <option value="PARTIAL">PARTIAL</option>
          <option value="PAID">PAID</option>
          <option value="REFUNDED">REFUNDED</option>
          <option value="CANCELLED">CANCELLED</option>
        </select>

        {isAdminScope ? (
          <select
            value={doctorFilter}
            onChange={(e) => {
              setDoctorFilter(e.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none"
          >
            <option value="">All Doctors</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.fullName}
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {loading ? (
        <LoadingState label="Loading invoices..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : invoices.length === 0 ? (
        <EmptyState
          title="No invoices found"
          description="Generate an invoice after a patient consultation or adjust your filters."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Invoice #</th>
                  <th className="px-5 py-3.5">Patient</th>
                  <th className="px-5 py-3.5">Doctor</th>
                  <th className="px-5 py-3.5">Visit Date</th>
                  <th className="px-5 py-3.5 text-right">Total (INR)</th>
                  <th className="px-5 py-3.5 text-right">Outstanding</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5 font-mono text-xs font-bold text-slate-900">
                      {inv.invoiceNumber}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="font-medium text-slate-900">{inv.patientName}</div>
                      <div className="font-mono text-xs text-slate-400">{inv.patientCode}</div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">{inv.doctorName}</td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">{inv.visitDate}</td>
                    <td className="px-5 py-3.5 text-right font-semibold text-slate-900">
                      ₹{inv.totalAmount}
                    </td>
                    <td className="px-5 py-3.5 text-right text-xs font-medium text-slate-600">
                      ₹{inv.outstandingAmount}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge variant={statusVariant(inv.paymentStatus)}>
                        {inv.paymentStatus}
                      </StatusBadge>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void openDetail(inv.id)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-teal-700"
                          title="View & Record Payment"
                        >
                          <Eye className="h-4 w-4" />
                        </button>
                        {canDownload ? (
                          <button
                            type="button"
                            onClick={() => void handleDownloadPdf(inv)}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-sky-700"
                            title="Download PDF"
                          >
                            <Download className="h-4 w-4" />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {meta && meta.totalPages > 1 ? (
            <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
              <span>
                Page {meta.page} of {meta.totalPages} ({meta.total} invoices)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Generate Visit Invoice"
        subtitle="Enter the consultation or service charges directly for this visit."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Link Appointment (optional)
              </label>
              <select
                value={appointmentId}
                onChange={(e) => handleAppointmentPick(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              >
                <option value="">Direct Patient Invoice</option>
                {appointments.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.appointmentDate} {a.startTime.slice(0, 5)} · {a.patientName} ({a.status})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Patient *</label>
              <select
                required
                disabled={Boolean(appointmentId)}
                value={patientId}
                onChange={(e) => setPatientId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-50 focus:border-teal-500 focus:outline-none"
              >
                {patients.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.fullName} ({p.patientCode})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Visit Date *</label>
            <input
              type="date"
              required
              value={visitDate}
              onChange={(e) => setVisitDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm sm:w-52 focus:border-teal-500 focus:outline-none"
            />
          </div>

          <div className="space-y-2 rounded-xl border border-slate-200 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                Line Items
              </span>
              <button
                type="button"
                onClick={() =>
                  setLineItems((prev) => [
                    ...prev,
                    { description: '', quantity: 1, unitPrice: '0' },
                  ])
                }
                className="text-xs font-semibold text-teal-700 hover:text-teal-800"
              >
                + Add Line Item
              </button>
            </div>

            {lineItems.map((item, idx) => (
              <div key={idx} className="grid grid-cols-12 items-center gap-2">
                <input
                  type="text"
                  required
                  placeholder="Service description"
                  value={item.description}
                  onChange={(e) =>
                    setLineItems((prev) =>
                      prev.map((it, i) => (i === idx ? { ...it, description: e.target.value } : it)),
                    )
                  }
                  className="col-span-6 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                />
                <input
                  type="number"
                  min={1}
                  required
                  value={item.quantity}
                  onChange={(e) =>
                    setLineItems((prev) =>
                      prev.map((it, i) =>
                        i === idx ? { ...it, quantity: Number(e.target.value) } : it,
                      ),
                    )
                  }
                  className="col-span-2 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                />
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  required
                  placeholder="Fee"
                  value={item.unitPrice}
                  onChange={(e) =>
                    setLineItems((prev) =>
                      prev.map((it, i) => (i === idx ? { ...it, unitPrice: e.target.value } : it)),
                    )
                  }
                  className="col-span-3 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm"
                />
                <button
                  type="button"
                  disabled={lineItems.length === 1}
                  onClick={() => setLineItems((prev) => prev.filter((_, i) => i !== idx))}
                  className="col-span-1 flex justify-center text-rose-500 disabled:opacity-30"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Discount (INR)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={discountAmount}
                onChange={(e) => setDiscountAmount(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Tax (INR)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={taxAmount}
                onChange={(e) => setTaxAmount(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div className="rounded-xl bg-slate-50 px-3 py-2 text-right">
              <div className="text-[11px] font-semibold uppercase text-slate-400">Invoice Total</div>
              <div className="text-lg font-bold text-slate-900">₹{draftTotals.total.toFixed(2)}</div>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 p-3.5">
            <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={collectNow}
                onChange={(e) => {
                  setCollectNow(e.target.checked);
                  if (e.target.checked && !initialAmount) {
                    setInitialAmount(draftTotals.total.toFixed(2));
                  }
                }}
              />
              Record initial payment now
            </label>
            {collectNow ? (
              <div className="mt-3 grid gap-3 sm:grid-cols-3">
                <input
                  type="number"
                  min={0.01}
                  step="0.01"
                  required
                  placeholder="Amount paid"
                  value={initialAmount}
                  onChange={(e) => setInitialAmount(e.target.value)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                />
                <select
                  value={initialMethod}
                  onChange={(e) => setInitialMethod(e.target.value as PaymentMethod)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                >
                  <option value="CASH">CASH</option>
                  <option value="UPI">UPI</option>
                  <option value="CARD">CARD</option>
                  <option value="BANK_TRANSFER">BANK_TRANSFER</option>
                  <option value="OTHER">OTHER</option>
                </select>
                <input
                  type="text"
                  placeholder="Reference (optional)"
                  value={initialRef}
                  onChange={(e) => setInitialRef(e.target.value)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                />
              </div>
            ) : null}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
            >
              {submitting ? 'Generating...' : 'Generate Invoice'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(detailModal)}
        onClose={() => setDetailModal(null)}
        title={detailModal ? `Invoice ${detailModal.invoiceNumber}` : ''}
        subtitle={
          detailModal
            ? `${detailModal.patientName} (${detailModal.patientCode}) · Visit ${detailModal.visitDate}`
            : ''
        }
        maxWidthClass="max-w-2xl"
      >
        {detailModal ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 p-4">
              <div>
                <p className="text-xs text-slate-500">Doctor: {detailModal.doctorName}</p>
                <p className="text-xs text-slate-500">
                  Issued (IST): {formatDateTimeIST(detailModal.issuedAt)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge variant={statusVariant(detailModal.paymentStatus)}>
                  {detailModal.paymentStatus}
                </StatusBadge>
                {canDownload ? (
                  <button
                    type="button"
                    onClick={() => void handleDownloadPdf(detailModal)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-700"
                  >
                    <Download className="h-3.5 w-3.5" />
                    PDF
                  </button>
                ) : null}
              </div>
            </div>

            <div className="overflow-hidden rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 font-semibold text-slate-500">
                  <tr>
                    <th className="px-4 py-2.5">Description</th>
                    <th className="px-4 py-2.5 text-right">Qty</th>
                    <th className="px-4 py-2.5 text-right">Unit Fee</th>
                    <th className="px-4 py-2.5 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {detailModal.lineItems.map((it) => (
                    <tr key={it.id}>
                      <td className="px-4 py-2.5 font-medium text-slate-800">{it.description}</td>
                      <td className="px-4 py-2.5 text-right">{it.quantity}</td>
                      <td className="px-4 py-2.5 text-right">₹{it.unitPrice}</td>
                      <td className="px-4 py-2.5 text-right font-semibold">₹{it.lineTotal}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="space-y-1 border-t border-slate-100 bg-slate-50/70 px-4 py-3 text-xs">
                <div className="flex justify-between">
                  <span>Subtotal / Discount / Tax</span>
                  <span>
                    ₹{detailModal.subtotalAmount} − ₹{detailModal.discountAmount} + ₹
                    {detailModal.taxAmount}
                  </span>
                </div>
                <div className="flex justify-between text-sm font-bold text-slate-900">
                  <span>Total / Paid / Refunded / Outstanding</span>
                  <span>
                    ₹{detailModal.totalAmount} · Paid ₹{detailModal.paidAmount} · Ref ₹
                    {detailModal.refundedAmount} · Due ₹{detailModal.outstandingAmount}
                  </span>
                </div>
              </div>
            </div>

            {canCreate && detailModal.paymentStatus !== 'CANCELLED' ? (
              <form
                onSubmit={handleRecordPayment}
                className="space-y-3 rounded-xl border border-slate-200 p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-700">
                    <CreditCard className="h-4 w-4 text-teal-600" />
                    Record Payment or Refund
                  </span>
                  {Number(detailModal.paidAmount) - Number(detailModal.refundedAmount) <= 0 ? (
                    <button
                      type="button"
                      disabled={recordingPay}
                      onClick={handleCancelInvoice}
                      className="text-xs font-semibold text-rose-600 hover:underline"
                    >
                      Cancel Invoice
                    </button>
                  ) : null}
                </div>

                <div className="grid gap-2.5 sm:grid-cols-4">
                  <select
                    value={entryType}
                    onChange={(e) => setEntryType(e.target.value as PaymentEntryType)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold"
                  >
                    <option value="PAYMENT">PAYMENT</option>
                    <option value="REFUND">REFUND</option>
                  </select>
                  <input
                    type="number"
                    min={0.01}
                    step="0.01"
                    required
                    placeholder="Amount"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  >
                    <option value="CASH">CASH</option>
                    <option value="UPI">UPI</option>
                    <option value="CARD">CARD</option>
                    <option value="BANK_TRANSFER">BANK_TRANSFER</option>
                    <option value="OTHER">OTHER</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Ref # (optional)"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="flex items-center justify-between gap-2">
                  <input
                    type="text"
                    placeholder="Payment / refund note (optional)"
                    value={payNotes}
                    onChange={(e) => setPayNotes(e.target.value)}
                    className="flex-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={recordingPay}
                    className="rounded-lg bg-teal-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
                  >
                    {recordingPay ? 'Saving...' : 'Submit'}
                  </button>
                </div>
              </form>
            ) : null}

            {detailModal.payments.length > 0 ? (
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Payment &amp; Refund Ledger
                </p>
                <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
                  {detailModal.payments.map((p) => (
                    <div key={p.id} className="flex items-center justify-between px-4 py-2.5 text-xs">
                      <div>
                        <StatusBadge variant={p.entryType === 'PAYMENT' ? 'emerald' : 'rose'}>
                          {p.entryType}
                        </StatusBadge>
                        <span className="ml-2 font-medium text-slate-800">{p.paymentMethod}</span>
                        {p.referenceNumber ? (
                          <span className="ml-2 font-mono text-slate-400">({p.referenceNumber})</span>
                        ) : null}
                      </div>
                      <div className="text-right">
                        <div className="font-semibold text-slate-900">₹{p.amount}</div>
                        <div className="text-[11px] text-slate-400">
                          {formatDateTimeIST(p.paidAt)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
