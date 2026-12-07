import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, FileText, Receipt, Search } from 'lucide-react';
import { EmptyState } from '../../shared/components/EmptyState';
import { ErrorState } from '../../shared/components/ErrorState';
import { LoadingState } from '../../shared/components/LoadingState';
import { StatusBadge } from '../../shared/components/StatusBadge';
import type { PaginationMeta, UserRecord, VisitRecord } from '../../shared/types/api';
import { formatDateTimeIST, getApiErrorMessage } from '../../shared/utils/date';
import { hasAnyPermission, hasPermission, useAuthStore } from '../auth/auth.store';
import { listAssignableDoctorsApi } from '../patients/patients.api';
import { listVisitsApi } from './visits.api';

export function VisitsPage() {
  const { user } = useAuthStore();
  const isAdminScope = hasAnyPermission(user, [
    'appointments.view_all',
    'invoices.view_all',
    'users.view',
  ]);
  const canCreateInvoice = hasPermission(user, 'invoices.create');
  const canViewInvoices = hasPermission(user, 'invoices.view');

  const [visits, setVisits] = useState<VisitRecord[]>([]);
  const [doctors, setDoctors] = useState<UserRecord[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [doctorFilter, setDoctorFilter] = useState('');
  const [page, setPage] = useState(1);

  const loadVisits = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [visitsRes, docs] = await Promise.all([
        listVisitsApi({
          page,
          limit: 15,
          search: search.trim() || undefined,
          doctorId: isAdminScope && doctorFilter ? doctorFilter : undefined,
        }),
        isAdminScope ? listAssignableDoctorsApi().catch(() => []) : Promise.resolve([]),
      ]);
      setVisits(visitsRes.data);
      setMeta(visitsRes.meta);
      setDoctors(docs);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to fetch visits.'));
    } finally {
      setLoading(false);
    }
  }, [page, search, doctorFilter, isAdminScope]);

  useEffect(() => {
    void loadVisits();
  }, [loadVisits]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Completed Visits</h1>
          <p className="mt-1 text-sm text-slate-500">
            Completed consultation records ready for visit outcome notes and billing.
          </p>
        </div>
        <Link
          to="/appointments"
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          <FileText className="h-4 w-4 text-teal-600" />
          View Appointments
        </Link>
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
            placeholder="Search by visit code, appointment code, or patient..."
            className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm focus:border-teal-500 focus:outline-none"
          />
        </div>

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
      </div>

      {loading ? (
        <LoadingState label="Loading visits..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadVisits} />
      ) : visits.length === 0 ? (
        <EmptyState
          title="No completed visits found"
          description="Complete a scheduled or confirmed appointment to create a visit record."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Visit Code</th>
                  <th className="px-4 py-3">Visited At (IST)</th>
                  <th className="px-4 py-3">Patient</th>
                  {isAdminScope ? <th className="px-4 py-3">Doctor</th> : null}
                  <th className="px-4 py-3">Appointment</th>
                  <th className="px-4 py-3">Billing</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visits.map((visit) => (
                  <tr key={visit.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-900">
                      <span className="inline-flex items-center gap-1.5">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        {visit.visitCode}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {formatDateTimeIST(visit.visitedAt)}
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        to={`/patients/${visit.patientId}`}
                        className="font-semibold text-teal-700 hover:underline"
                      >
                        {visit.patientName}
                      </Link>
                      <div className="text-xs text-slate-500">{visit.patientCode}</div>
                    </td>
                    {isAdminScope ? (
                      <td className="px-4 py-3 text-slate-700">{visit.doctorName}</td>
                    ) : null}
                    <td className="px-4 py-3">
                      <Link
                        to={`/appointments/${visit.appointmentId}`}
                        className="font-mono text-xs font-semibold text-sky-700 hover:underline"
                      >
                        {visit.appointmentCode}
                      </Link>
                      <div className="text-xs text-slate-500">
                        {visit.appointmentDate} · {visit.startTime.slice(0, 5)}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {visit.invoiceId ? (
                        <StatusBadge variant="emerald">
                          {visit.invoiceNumber} ({visit.invoiceStatus})
                        </StatusBadge>
                      ) : (
                        <StatusBadge variant="amber">Not Invoiced</StatusBadge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {visit.invoiceId && canViewInvoices ? (
                        <Link
                          to={`/invoices/${visit.invoiceId}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                        >
                          View Invoice
                        </Link>
                      ) : !visit.invoiceId && canCreateInvoice ? (
                        <Link
                          to={`/invoices/new?visitId=${visit.id}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
                        >
                          <Receipt className="h-3.5 w-3.5" />
                          Create Invoice
                        </Link>
                      ) : null}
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
