import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, Eye, Plus, Search, X } from 'lucide-react';
import { EmptyState } from '../../shared/components/EmptyState';
import { ErrorState } from '../../shared/components/ErrorState';
import { LoadingState } from '../../shared/components/LoadingState';
import { StatusBadge } from '../../shared/components/StatusBadge';
import type {
  AppointmentRecord,
  AppointmentSortBy,
  AppointmentStatus,
  PaginationMeta,
  SortOrder,
  UserRecord,
} from '../../shared/types/api';
import { formatDateIST, getApiErrorMessage } from '../../shared/utils/date';
import { hasAnyPermission, hasPermission, useAuthStore } from '../auth/auth.store';
import { listAssignableDoctorsApi } from '../patients/patients.api';
import { AppointmentFormModal } from './AppointmentFormModal';
import { listAppointmentsApi } from './calendar.api';

function statusVariant(status: AppointmentStatus): 'emerald' | 'sky' | 'amber' | 'rose' | 'slate' {
  switch (status) {
    case 'COMPLETED':
      return 'emerald';
    case 'CONFIRMED':
      return 'sky';
    case 'SCHEDULED':
      return 'amber';
    case 'CANCELLED':
      return 'rose';
    default:
      return 'slate';
  }
}

export function AppointmentsPage() {
  const { user } = useAuthStore();
  const canCreate = hasAnyPermission(user, ['appointments.create', 'calendar.create']);
  const canViewAll = hasAnyPermission(user, ['appointments.view_all', 'users.view']);
  const canFetchDoctors = hasPermission(user, 'users.view');

  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [doctors, setDoctors] = useState<UserRecord[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<AppointmentStatus | ''>('');
  const [doctorFilter, setDoctorFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortBy, setSortBy] = useState<AppointmentSortBy>('appointment_date');
  const [sortOrder, setSortOrder] = useState<SortOrder>('asc');
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);

  const hasFilters = Boolean(search.trim() || statusFilter || doctorFilter || fromDate || toDate);

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('');
    setDoctorFilter('');
    setFromDate('');
    setToDate('');
    setSortBy('appointment_date');
    setSortOrder('asc');
    setPage(1);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [res, docs] = await Promise.all([
        listAppointmentsApi({
          page,
          limit: 20,
          from: fromDate || undefined,
          to: toDate || undefined,
          status: statusFilter,
          doctorId: canViewAll && doctorFilter ? doctorFilter : undefined,
          search: search.trim() || undefined,
          sortBy,
          sortOrder,
        }),
        canFetchDoctors ? listAssignableDoctorsApi().catch(() => []) : Promise.resolve([]),
      ]);
      setAppointments(res.data);
      setMeta(res.meta);
      setDoctors(docs);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to fetch appointments.'));
    } finally {
      setLoading(false);
    }
  }, [page, fromDate, toDate, statusFilter, doctorFilter, search, sortBy, sortOrder, canViewAll, canFetchDoctors]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-900">Appointments</h1>
            {meta ? <StatusBadge variant="slate">{meta.total} total</StatusBadge> : null}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {canViewAll
              ? 'Chronological appointment list across doctors with server-side filters.'
              : 'Your chronological patient appointment list.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to="/calendar"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <CalendarDays className="h-4 w-4" />
            Calendar View
          </Link>
          {canCreate ? (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-teal-700"
            >
              <Plus className="h-4 w-4" />
              Schedule Visit
            </button>
          ) : null}
        </div>
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search code, patient, or phone..."
              className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as AppointmentStatus | '');
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700"
          >
            <option value="">All Statuses</option>
            <option value="SCHEDULED">SCHEDULED</option>
            <option value="CONFIRMED">CONFIRMED</option>
            <option value="COMPLETED">COMPLETED</option>
            <option value="CANCELLED">CANCELLED</option>
            <option value="NO_SHOW">NO_SHOW</option>
          </select>

          {canViewAll ? (
            <select
              value={doctorFilter}
              onChange={(e) => {
                setDoctorFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700"
            >
              <option value="">All Doctors</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.fullName}
                </option>
              ))}
            </select>
          ) : null}

          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
            aria-label="From date"
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700"
          />

          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(1);
            }}
            aria-label="To date"
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs">
          <div className="flex items-center gap-2 text-slate-600">
            <span>Sort:</span>
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as AppointmentSortBy);
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
            >
              <option value="appointment_date">Appointment Date &amp; Time</option>
              <option value="created_at">Created Date</option>
              <option value="status">Status</option>
              <option value="appointment_code">Code</option>
            </select>
            <select
              value={sortOrder}
              onChange={(e) => {
                setSortOrder(e.target.value as SortOrder);
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs"
            >
              <option value="asc">Ascending</option>
              <option value="desc">Descending</option>
            </select>
          </div>

          {hasFilters ? (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 font-semibold text-slate-700 hover:bg-slate-200"
            >
              <X className="h-3.5 w-3.5" />
              Clear Filters
            </button>
          ) : null}
        </div>
      </div>

      {loading ? (
        <LoadingState label="Loading appointments..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : appointments.length === 0 ? (
        <EmptyState
          title="No appointments found"
          description="Adjust your search filters or schedule a new appointment."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Code</th>
                  <th className="px-5 py-3.5">Date &amp; Time</th>
                  <th className="px-5 py-3.5">Patient</th>
                  {canViewAll ? <th className="px-5 py-3.5">Doctor</th> : null}
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Created (IST)</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {appointments.map((appt) => (
                  <tr key={appt.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-700">
                      {appt.appointmentCode}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <div className="font-semibold text-slate-900">{appt.appointmentDate}</div>
                      <div className="font-mono text-xs text-slate-500">
                        {appt.startTime.slice(0, 5)}–{appt.endTime.slice(0, 5)}
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <Link
                        to={`/patients/${appt.patientId}`}
                        className="font-semibold text-slate-900 hover:text-teal-700"
                      >
                        {appt.patientName}
                      </Link>
                      <div className="font-mono text-xs text-slate-400">{appt.patientCode}</div>
                    </td>
                    {canViewAll ? (
                      <td className="px-5 py-3.5 text-xs text-slate-600">{appt.doctorName}</td>
                    ) : null}
                    <td className="px-5 py-3.5">
                      <StatusBadge variant={statusVariant(appt.status)}>{appt.status}</StatusBadge>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500">
                      {formatDateIST(appt.createdAt)}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <Link
                        to={`/appointments/${appt.id}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Details
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {meta && meta.totalPages > 1 ? (
            <div className="flex flex-col gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <span>
                Page {meta.page} of {meta.totalPages} ({meta.total} appointments)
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

      <AppointmentFormModal
        open={createOpen}
        mode="create"
        appointment={null}
        defaultDate={new Date().toISOString().slice(0, 10)}
        doctors={doctors}
        onClose={() => setCreateOpen(false)}
        onSaved={() => void loadData()}
      />
    </div>
  );
}
