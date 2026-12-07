import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Ban,
  CheckCircle2,
  CreditCard,
  Download,
  Edit2,
  Receipt,
  Send,
  Stethoscope,
  User,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { EmptyState } from '../../shared/components/EmptyState';
import { ErrorState } from '../../shared/components/ErrorState';
import { LoadingState } from '../../shared/components/LoadingState';
import { Modal } from '../../shared/components/Modal';
import { StatusBadge } from '../../shared/components/StatusBadge';
import type {
  InvoiceDetailRecord,
  InvoiceLifecycleStatus,
  PaymentEntryType,
  PaymentMethod,
} from '../../shared/types/api';
import { formatDateTimeIST, getApiErrorMessage } from '../../shared/utils/date';
import { hasPermission, useAuthStore } from '../auth/auth.store';
import {
  downloadInvoicePdfApi,
  getInvoiceDetailApi,
  issueInvoiceApi,
  recordInvoicePaymentApi,
  voidInvoiceApi,
} from './invoices.api';

function lifecycleBadge(status: InvoiceLifecycleStatus): 'emerald' | 'sky' | 'amber' | 'rose' | 'slate' {
  switch (status) {
    case 'PAID':
      return 'emerald';
    case 'PARTIALLY_PAID':
      return 'amber';
    case 'ISSUED':
      return 'sky';
    case 'VOID':
      return 'rose';
    default:
      return 'slate';
  }
}

export function InvoiceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuthStore();

  const canCreate = hasPermission(user, 'invoices.create');
  const canIssue = hasPermission(user, 'invoices.issue');
  const canDownload = hasPermission(user, 'invoices.download');
  const canVoid = hasPermission(user, 'invoices.void');
  const canPay = hasPermission(user, 'payments.create');
  const canViewPayments = hasPermission(user, 'payments.view');

  const [invoice, setInvoice] = useState<InvoiceDetailRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [payOpen, setPayOpen] = useState(false);
  const [entryType, setEntryType] = useState<PaymentEntryType>('PAYMENT');
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState<PaymentMethod>('CASH');
  const [payRef, setPayRef] = useState('');
  const [payNotes, setPayNotes] = useState('');

  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState('');

  const loadDetail = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const detail = await getInvoiceDetailApi(id);
      setInvoice(detail);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load invoice detail.'));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  if (loading) return <LoadingState label="Loading invoice..." />;
  if (error) return <ErrorState message={error} onRetry={loadDetail} />;
  if (!invoice) return null;

  const isDraft = invoice.status === 'DRAFT';
  const isVoid = invoice.status === 'VOID';
  const outstandingNum = Number(invoice.balanceAmount);
  const netPaidNum = Number(invoice.paidAmount) - Number(invoice.refundedAmount);

  const handleIssue = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const updated = await issueInvoiceApi(invoice.id);
      setInvoice(updated);
      toast.success(`Invoice ${updated.invoiceNumber} issued.`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to issue invoice.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadPdf = async () => {
    try {
      await downloadInvoicePdfApi(invoice.id, invoice.invoiceNumber);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to download PDF.'));
    }
  };

  const handlePaymentSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const amount = Number(payAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast.error('Enter a valid positive amount.');
      return;
    }
    setBusy(true);
    try {
      const updated = await recordInvoicePaymentApi(invoice.id, {
        entryType,
        amount,
        paymentMethod: payMethod,
        referenceNumber: payRef.trim() || null,
        notes: payNotes.trim() || null,
      });
      setInvoice(updated);
      setPayOpen(false);
      setPayAmount('');
      setPayRef('');
      setPayNotes('');
      toast.success(entryType === 'PAYMENT' ? 'Payment recorded.' : 'Refund recorded.');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to record transaction.'));
    } finally {
      setBusy(false);
    }
  };

  const handleVoidSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (voidReason.trim().length < 3) {
      toast.error('Provide a reason (minimum 3 characters) to void this invoice.');
      return;
    }
    setBusy(true);
    try {
      const updated = await voidInvoiceApi(invoice.id, voidReason.trim());
      setInvoice(updated);
      setVoidOpen(false);
      setVoidReason('');
      toast.success('Invoice voided.');
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to void invoice.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Link
            to="/invoices"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            aria-label="Back to invoices"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold text-slate-900">{invoice.invoiceNumber}</h1>
              <StatusBadge variant={lifecycleBadge(invoice.status)}>{invoice.status}</StatusBadge>
              {!isDraft && !isVoid ? (
                <StatusBadge variant="slate">{invoice.paymentStatus}</StatusBadge>
              ) : null}
            </div>
            <p className="mt-0.5 text-sm text-slate-500">
              Invoice Date: {invoice.invoiceDate}
              {invoice.dueDate ? ` · Due: ${invoice.dueDate}` : ''} · Currency: {invoice.currencyCode}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {isDraft && canCreate ? (
            <Link
              to={`/invoices/new?invoiceId=${invoice.id}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Edit2 className="h-4 w-4" />
              Edit Draft
            </Link>
          ) : null}

          {isDraft && canIssue ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleIssue}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-700"
            >
              <Send className="h-4 w-4" />
              Issue Invoice
            </button>
          ) : null}

          {!isDraft && !isVoid && canPay && outstandingNum > 0 ? (
            <button
              type="button"
              onClick={() => {
                setEntryType('PAYMENT');
                setPayAmount(invoice.balanceAmount);
                setPayOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <CreditCard className="h-4 w-4" />
              Record Payment
            </button>
          ) : null}

          {!isDraft && canDownload ? (
            <button
              type="button"
              onClick={handleDownloadPdf}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-4 w-4" />
              Download PDF
            </button>
          ) : null}

          {!isVoid && canVoid && netPaidNum <= 0 ? (
            <button
              type="button"
              onClick={() => setVoidOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              <Ban className="h-4 w-4" />
              Void Invoice
            </button>
          ) : null}
        </div>
      </div>

      {isVoid ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
          <div className="font-semibold">Voided Invoice</div>
          <div className="mt-1 text-xs">
            Voided At (IST): {formatDateTimeIST(invoice.voidedAt)} · Reason:{' '}
            {invoice.voidReason || 'Not specified'}
          </div>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-900">
              <User className="h-4 w-4 text-teal-600" />
              Patient &amp; Doctor
            </div>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Patient</dt>
                <dd className="mt-0.5">
                  <Link
                    to={`/patients/${invoice.patientId}`}
                    className="font-semibold text-teal-700 hover:underline"
                  >
                    {invoice.patientName} ({invoice.patientCode})
                  </Link>
                  {invoice.patientPhone ? (
                    <div className="font-mono text-xs text-slate-500">{invoice.patientPhone}</div>
                  ) : null}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Consulting Doctor</dt>
                <dd className="mt-0.5 flex items-center gap-1.5 font-medium text-slate-800">
                  <Stethoscope className="h-3.5 w-3.5 text-teal-600" />
                  <span>{invoice.doctorName}</span>
                  {invoice.doctorCode ? (
                    <span className="font-mono text-xs text-slate-400">({invoice.doctorCode})</span>
                  ) : null}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Visit &amp; Appointment</dt>
                <dd className="mt-0.5 space-y-0.5 text-xs text-slate-700">
                  <div>Visit Date: {invoice.visitDate}</div>
                  {invoice.visitCode ? <div>Visit Code: {invoice.visitCode}</div> : null}
                  {invoice.appointmentId ? (
                    <div>
                      <Link
                        to={`/appointments/${invoice.appointmentId}`}
                        className="font-semibold text-sky-700 hover:underline"
                      >
                        Appointment {invoice.appointmentCode || ''}
                      </Link>
                    </div>
                  ) : null}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Receipt className="h-4 w-4 text-teal-600" />
              Financial Summary
            </div>
            <dl className="space-y-2.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-600">Subtotal</dt>
                <dd className="font-mono">
                  {invoice.currencyCode} {invoice.subtotalAmount}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600">
                  Discount{invoice.discountType ? ` (${invoice.discountType})` : ''}
                </dt>
                <dd className="font-mono text-rose-700">
                  - {invoice.currencyCode} {invoice.discountAmount}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600">
                  Tax{invoice.taxRate ? ` (${invoice.taxRate}%)` : ''}
                </dt>
                <dd className="font-mono">
                  {invoice.currencyCode} {invoice.taxAmount}
                </dd>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2.5 font-bold text-slate-900">
                <dt>Grand Total</dt>
                <dd className="font-mono">
                  {invoice.currencyCode} {invoice.totalAmount}
                </dd>
              </div>
              <div className="flex justify-between text-emerald-700">
                <dt>Paid</dt>
                <dd className="font-mono">
                  {invoice.currencyCode} {invoice.paidAmount}
                </dd>
              </div>
              {Number(invoice.refundedAmount) > 0 ? (
                <div className="flex justify-between text-rose-700">
                  <dt>Refunded</dt>
                  <dd className="font-mono">
                    {invoice.currencyCode} {invoice.refundedAmount}
                  </dd>
                </div>
              ) : null}
              <div className="flex justify-between border-t border-slate-200 pt-2.5 font-bold text-slate-900">
                <dt>Outstanding Balance</dt>
                <dd className="font-mono">
                  {invoice.currencyCode} {invoice.balanceAmount}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        <div className="space-y-6 lg:col-span-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="mb-4 text-lg font-semibold text-slate-900">Line Items</h2>
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5">Description</th>
                    <th className="px-3 py-2.5 text-right">Days</th>
                    <th className="px-3 py-2.5 text-right">Price / Day</th>
                    <th className="px-3 py-2.5 text-right">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {invoice.lineItems.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2.5 font-medium text-slate-900">
                        <div>{item.description}</div>
                        {item.serviceCode ? (
                          <div className="font-mono text-[11px] font-normal text-slate-500">
                            Service: {item.serviceCode}
                          </div>
                        ) : null}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs">{item.quantity}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-xs">
                        {invoice.currencyCode} {item.unitPrice}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-900">
                        {invoice.currencyCode} {item.lineTotal}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {invoice.notes ? (
              <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50 p-3 text-xs text-slate-700">
                <strong className="text-slate-900">Notes:</strong> {invoice.notes}
              </div>
            ) : null}
          </div>

          {canViewPayments ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                  <h2 className="text-lg font-semibold text-slate-900">Payment History</h2>
                </div>
                {!isDraft && !isVoid && canPay && netPaidNum > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setEntryType('REFUND');
                      setPayAmount(String(netPaidNum.toFixed(2)));
                      setPayOpen(true);
                    }}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Record Refund
                  </button>
                ) : null}
              </div>

              {invoice.payments.length === 0 ? (
                <EmptyState
                  title="No payments recorded"
                  description={
                    isDraft
                      ? 'Issue this invoice before recording payments.'
                      : 'Use Record Payment to capture cash, UPI, card, or bank transfer receipts.'
                  }
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                    <thead className="bg-slate-50 font-semibold uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-3 py-2">Payment No</th>
                        <th className="px-3 py-2">Date (IST)</th>
                        <th className="px-3 py-2">Type</th>
                        <th className="px-3 py-2">Method</th>
                        <th className="px-3 py-2">Reference</th>
                        <th className="px-3 py-2 text-right">Amount</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {invoice.payments.map((pay) => (
                        <tr key={pay.id}>
                          <td className="px-3 py-2 font-mono font-semibold text-slate-900">
                            {pay.paymentNumber}
                          </td>
                          <td className="px-3 py-2 text-slate-600">
                            {formatDateTimeIST(pay.paidAt)}
                          </td>
                          <td className="px-3 py-2">
                            <StatusBadge variant={pay.entryType === 'PAYMENT' ? 'emerald' : 'rose'}>
                              {pay.entryType}
                            </StatusBadge>
                          </td>
                          <td className="px-3 py-2 text-slate-700">{pay.paymentMethod}</td>
                          <td className="px-3 py-2 text-slate-500">
                            {pay.referenceNumber || '—'}
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold">
                            {invoice.currencyCode} {pay.amount}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>

      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title={entryType === 'PAYMENT' ? 'Record Payment' : 'Record Refund'}
        subtitle={`Invoice ${invoice.invoiceNumber} · Outstanding: ${invoice.currencyCode} ${invoice.balanceAmount}`}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handlePaymentSubmit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Amount ({invoice.currencyCode}) *
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={payAmount}
                onChange={(e) => setPayAmount(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Method *</label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              >
                <option value="CASH">CASH</option>
                <option value="UPI">UPI</option>
                <option value="CARD">CARD</option>
                <option value="BANK_TRANSFER">BANK_TRANSFER</option>
                <option value="OTHER">OTHER</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Reference Number (optional)
            </label>
            <input
              type="text"
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="Transaction / UTR / Receipt reference"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Notes (optional)</label>
            <input
              type="text"
              value={payNotes}
              onChange={(e) => setPayNotes(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => setPayOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
            >
              {busy ? 'Recording...' : entryType === 'PAYMENT' ? 'Save Payment' : 'Save Refund'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={voidOpen}
        onClose={() => setVoidOpen(false)}
        title="Void Invoice"
        subtitle={`Voiding ${invoice.invoiceNumber} preserves audit history and excludes it from receivables.`}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleVoidSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Void Reason *
            </label>
            <textarea
              rows={3}
              required
              minLength={3}
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              placeholder="Reason for voiding this invoice..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => setVoidOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Keep Invoice
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {busy ? 'Voiding...' : 'Confirm Void'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
