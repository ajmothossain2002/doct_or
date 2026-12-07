import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowUpDown, Download, Eye, Plus, Search } from 'lucide-react';
import toast from 'react-hot-toast';
import { EmptyState } from '../../shared/components/EmptyState';
import { ErrorState } from '../../shared/components/ErrorState';
import { LoadingState } from '../../shared/components/LoadingState';
import { StatusBadge } from '../../shared/components/StatusBadge';
import type {
  InvoiceLifecycleStatus,
  InvoiceRecord,
  PaginationMeta,
  UserRecord,
} from '../../shared/types/api';
import { getApiErrorMessage } from '../../shared/utils/date';
import { hasAnyPermission, hasPermission, useAuthStore } from '../auth/auth.store';
import { listAssignableDoctorsApi } from '../patients/patients.api';
import { downloadInvoicePdfApi, listInvoicesApi } from './invoices.api';

function statusVariant(
  status: InvoiceLifecycleStatus,
): 'emerald' | 'sky' | 'amber' | 'rose' | 'slate' {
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

export function InvoicesPage() {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const canCreate = hasPermission(user, 'invoices.create');
  const canDownload = hasPermission(user, 'invoices.download');
  const isAdminScope = hasAnyPermission(user, ['invoices.view_all', 'users.view']);

  const [invoices, setInvoices] = useState<InvoiceRecord[]>([]);
  const [doctors, setDoctors] = useState<UserRecord[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<InvoiceLifecycleStatus | ''>('');
  const [doctorFilter, setDoctorFilter] = useState('');
  const [sortBy, setSortBy] = useState<'issued_at' | 'invoice_date' | 'total_amount' | 'invoice_number'>('issued_at');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const apptId = searchParams.get('appointmentId');
    const visitId = searchParams.get('visitId');
    if (canCreate && visitId) {
      navigate(`/invoices/new?visitId=${visitId}`, { replace: true });
    } else if (canCreate && apptId) {
      navigate(`/invoices/new?appointmentId=${apptId}`, { replace: true });
    }
  }, [searchParams, canCreate, navigate]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [invRes, docs] = await Promise.all([
        listInvoicesApi({
          page,
          limit: 15,
          search: search.trim() || undefined,
          status: statusFilter,
          doctorId: isAdminScope && doctorFilter ? doctorFilter : undefined,
          sortBy,
          sortOrder,
        }),
        isAdminScope ? listAssignableDoctorsApi().catch(() => []) : Promise.resolve([]),
      ]);
      setInvoices(invRes.data);
      setMeta(invRes.meta);
      setDoctors(docs);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to fetch invoices.'));
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, doctorFilter, sortBy, sortOrder, isAdminScope]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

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
            Per-visit invoices, drafts, payment tracking, and downloadable PDF receipts.
          </p>
        </div>

        {canCreate ? (
          <Link
            to="/invoices/new"
            className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-teal-700"
          >
            <Plus className="h-4 w-4" />
            Create Invoice
          </Link>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="relative w-full min-w-0 sm:min-w-[220px] sm:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search invoice no, visit code, or patient..."
            className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm focus:border-teal-500 focus:outline-none"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value as InvoiceLifecycleStatus | '');
          }}
          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none sm:w-auto"
        >
          <option value="">All Statuses</option>
          <option value="DRAFT">DRAFT</option>
          <option value="ISSUED">ISSUED</option>
          <option value="PARTIALLY_PAID">PARTIALLY_PAID</option>
          <option value="PAID">PAID</option>
          <option value="VOID">VOID</option>
        </select>

        {isAdminScope ? (
          <select
            value={doctorFilter}
            onChange={(e) => {
              setPage(1);
              setDoctorFilter(e.target.value);
            }}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none sm:w-auto"
          >
            <option value="">All Doctors</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.fullName}
              </option>
            ))}
          </select>
        ) : null}

        <div className="flex w-full items-center gap-1.5 sm:w-auto">
          <select
            value={sortBy}
            onChange={(e) => {
              setPage(1);
              setSortBy(
                e.target.value as
                  | 'issued_at'
                  | 'invoice_date'
                  | 'total_amount'
                  | 'invoice_number',
              );
            }}
            className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm sm:flex-initial"
          >
            <option value="issued_at">Sort: Issued Date</option>
            <option value="invoice_date">Sort: Invoice Date</option>
            <option value="total_amount">Sort: Total Amount</option>
            <option value="invoice_number">Sort: Invoice Number</option>
          </select>
          <button
            type="button"
            onClick={() => setSortOrder((o) => (o === 'desc' ? 'asc' : 'desc'))}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
            {sortOrder.toUpperCase()}
          </button>
        </div>
      </div>

      {loading ? (
        <LoadingState label="Loading invoices..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : invoices.length === 0 ? (
        <EmptyState
          title="No invoices found"
          description="Complete an appointment visit and create an invoice to bill the consultation."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Invoice No</th>
                  <th className="px-4 py-3">Invoice Date</th>
                  <th className="px-4 py-3">Patient</th>
                  {isAdminScope ? <th className="px-4 py-3">Doctor</th> : null}
                  <th className="px-4 py-3 text-right">Total</th>
                  <th className="px-4 py-3 text-right">Paid</th>
                  <th className="px-4 py-3 text-right">Balance</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                      <Link to={`/invoices/${inv.id}`} className="text-teal-700 hover:underline">
                        {inv.invoiceNumber}
                      </Link>
                      {inv.visitCode ? (
                        <div className="text-[11px] font-normal text-slate-500">
                          {inv.visitCode}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">{inv.invoiceDate}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{inv.patientName}</div>
                      <div className="text-xs text-slate-500">{inv.patientCode}</div>
                    </td>
                    {isAdminScope ? (
                      <td className="px-4 py-3 text-slate-700">{inv.doctorName}</td>
                    ) : null}
                    <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                      {inv.currencyCode} {inv.totalAmount}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs text-emerald-700">
                      {inv.currencyCode} {inv.paidAmount}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs font-semibold text-slate-800">
                      {inv.currencyCode} {inv.balanceAmount}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge variant={statusVariant(inv.status)}>{inv.status}</StatusBadge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Link
                          to={`/invoices/${inv.id}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          View
                        </Link>
                        {canDownload && inv.status !== 'DRAFT' ? (
                          <button
                            type="button"
                            onClick={() => void handleDownloadPdf(inv)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            <Download className="h-3.5 w-3.5" />
                            PDF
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
            <div className="flex flex-col gap-2 border-t border-slate-200 px-4 py-3 text-xs text-slate-600 sm:flex-row sm:items-center sm:justify-between">
              <span>
                Page {meta.page} of {meta.totalPages} ({meta.total} total)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={meta.page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-50"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded-lg border border-slate-200 px-3 py-1 disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
