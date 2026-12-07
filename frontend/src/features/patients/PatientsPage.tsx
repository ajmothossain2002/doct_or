import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Archive,
  Edit2,
  Eye,
  Plus,
  RotateCcw,
  Search,
  UserPlus,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { ConfirmDialog } from '../../shared/components/ConfirmDialog';
import { EmptyState } from '../../shared/components/EmptyState';
import { ErrorState } from '../../shared/components/ErrorState';
import { LoadingState } from '../../shared/components/LoadingState';
import { StatusBadge } from '../../shared/components/StatusBadge';
import type {
  PaginationMeta,
  PatientRecord,
  PatientSortBy,
  PatientStatusFilter,
  SortOrder,
  UserRecord,
} from '../../shared/types/api';
import { formatDateIST, getApiErrorMessage } from '../../shared/utils/date';
import { hasAnyPermission, hasPermission, useAuthStore } from '../auth/auth.store';
import { PatientFormModal } from './PatientFormModal';
import {
  archivePatientApi,
  listAssignableDoctorsApi,
  listPatientsApi,
  restorePatientApi,
} from './patients.api';

export function PatientsPage() {
  const { user } = useAuthStore();
  const canCreate = hasPermission(user, 'patients.create');
  const canUpdate = hasPermission(user, 'patients.update');
  const canArchive = hasAnyPermission(user, ['patients.archive', 'patients.delete']);
  const canRestore = hasPermission(user, 'patients.restore');
  const canViewAll = hasPermission(user, 'patients.view_all');
  const canViewArchived = canViewAll || canRestore;
  const canFetchDoctors = hasPermission(user, 'users.view');

  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [doctors, setDoctors] = useState<UserRecord[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<PatientStatusFilter>('active');
  const [doctorFilter, setDoctorFilter] = useState('');
  const [createdFrom, setCreatedFrom] = useState('');
  const [createdTo, setCreatedTo] = useState('');
  const [sortBy, setSortBy] = useState<PatientSortBy>('updated_at');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingPatient, setEditingPatient] = useState<PatientRecord | null>(null);

  const [lifecycleTarget, setLifecycleTarget] = useState<{
    patient: PatientRecord;
    mode: 'archive' | 'restore';
  } | null>(null);
  const [lifecycleBusy, setLifecycleBusy] = useState(false);

  const hasActiveFilters = Boolean(
    search.trim() ||
      (canViewArchived && statusFilter !== 'active') ||
      doctorFilter ||
      createdFrom ||
      createdTo,
  );

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('active');
    setDoctorFilter('');
    setCreatedFrom('');
    setCreatedTo('');
    setSortBy('updated_at');
    setSortOrder('desc');
    setPage(1);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [patientsRes, doctorsList] = await Promise.all([
        listPatientsApi({
          page,
          limit: 15,
          search: search.trim() || undefined,
          status: canViewArchived ? statusFilter : 'active',
          sortBy,
          sortOrder,
          doctorId: canViewAll && doctorFilter ? doctorFilter : undefined,
          createdFrom: createdFrom || undefined,
          createdTo: createdTo || undefined,
        }),
        canFetchDoctors ? listAssignableDoctorsApi().catch(() => []) : Promise.resolve([]),
      ]);
      setPatients(patientsRes.data);
      setMeta(patientsRes.meta);
      setDoctors(doctorsList);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to fetch patients.'));
    } finally {
      setLoading(false);
    }
  }, [
    page,
    search,
    statusFilter,
    sortBy,
    sortOrder,
    doctorFilter,
    createdFrom,
    createdTo,
    canViewArchived,
    canViewAll,
    canFetchDoctors,
  ]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleConfirmLifecycle = async () => {
    if (!lifecycleTarget) return;
    setLifecycleBusy(true);
    try {
      if (lifecycleTarget.mode === 'archive') {
        await archivePatientApi(lifecycleTarget.patient.id);
        toast.success(`Archived ${lifecycleTarget.patient.fullName}.`);
      } else {
        await restorePatientApi(lifecycleTarget.patient.id);
        toast.success(`Restored ${lifecycleTarget.patient.fullName}.`);
      }
      setLifecycleTarget(null);
      await loadData();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Unable to update patient status.'));
    } finally {
      setLifecycleBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-900">Patients</h1>
            {meta ? (
              <StatusBadge variant="slate">{meta.total} total</StatusBadge>
            ) : null}
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {canViewAll
              ? 'Manage all clinic patient records, primary doctor assignments, and archive status.'
              : 'Register, search, and manage patients assigned to your practice.'}
          </p>
        </div>

        {canCreate ? (
          <button
            type="button"
            onClick={() => {
              setEditingPatient(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-teal-700"
          >
            <Plus className="h-4 w-4" />
            Add Patient
          </button>
        ) : null}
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
              placeholder="Search name, code, or phone..."
              aria-label="Search patients"
              className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>

          {canViewArchived ? (
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as PatientStatusFilter);
                setPage(1);
              }}
              aria-label="Filter by status"
              className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none"
            >
              <option value="active">Active Records</option>
              <option value="archived">Archived Records</option>
              <option value="all">All Statuses</option>
            </select>
          ) : null}

          {canViewAll ? (
            <select
              value={doctorFilter}
              onChange={(e) => {
                setDoctorFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by primary doctor"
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

          <input
            type="date"
            value={createdFrom}
            onChange={(e) => {
              setCreatedFrom(e.target.value);
              setPage(1);
            }}
            aria-label="Created from date"
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none"
          />

          <input
            type="date"
            value={createdTo}
            onChange={(e) => {
              setCreatedTo(e.target.value);
              setPage(1);
            }}
            aria-label="Created to date"
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-slate-600">
            <span className="font-medium">Sort by:</span>
            <select
              value={sortBy}
              onChange={(e) => {
                setSortBy(e.target.value as PatientSortBy);
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium"
            >
              <option value="updated_at">Recently Updated</option>
              <option value="created_at">Created Date</option>
              <option value="full_name">Patient Name</option>
              <option value="patient_code">Patient Code</option>
            </select>
            <select
              value={sortOrder}
              onChange={(e) => {
                setSortOrder(e.target.value as SortOrder);
                setPage(1);
              }}
              className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium"
            >
              <option value="desc">Descending</option>
              <option value="asc">Ascending</option>
            </select>
          </div>

          {hasActiveFilters ? (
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
        <LoadingState label="Loading patients..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : patients.length === 0 ? (
        <EmptyState
          title={hasActiveFilters ? 'No matching patients' : 'No patients registered yet'}
          description={
            hasActiveFilters
              ? 'No patient records match your current search or filter criteria.'
              : 'Register your first patient to create their profile and unique patient code.'
          }
          action={
            hasActiveFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Clear Filters
              </button>
            ) : canCreate ? (
              <button
                type="button"
                onClick={() => {
                  setEditingPatient(null);
                  setModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
              >
                <UserPlus className="h-4 w-4" />
                Add Patient
              </button>
            ) : null
          }
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Patient Code</th>
                  <th className="px-5 py-3.5">Name</th>
                  <th className="px-5 py-3.5">Phone</th>
                  {canViewAll ? <th className="px-5 py-3.5">Primary Doctor</th> : null}
                  <th className="px-5 py-3.5">Created (IST)</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {patients.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-700">
                      {p.patientCode}
                    </td>
                    <td className="px-5 py-3.5">
                      <Link
                        to={`/patients/${p.id}`}
                        className="font-semibold text-slate-900 hover:text-teal-700"
                      >
                        {p.fullName}
                      </Link>
                      {p.email ? <div className="text-xs text-slate-400">{p.email}</div> : null}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-600">
                      {p.phone || '—'}
                    </td>
                    {canViewAll ? (
                      <td className="px-5 py-3.5">
                        <StatusBadge variant="sky">{p.primaryDoctorName}</StatusBadge>
                      </td>
                    ) : null}
                    <td className="px-5 py-3.5 text-xs text-slate-500">
                      {formatDateIST(p.createdAt)}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge variant={p.isArchived ? 'rose' : 'emerald'}>
                        {p.isArchived ? 'Archived' : 'Active'}
                      </StatusBadge>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Link
                          to={`/patients/${p.id}`}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-teal-700"
                          title="View patient detail"
                        >
                          <Eye className="h-4 w-4" />
                        </Link>
                        {!p.isArchived && canUpdate ? (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingPatient(p);
                              setModalOpen(true);
                            }}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                            title="Edit patient"
                          >
                            <Edit2 className="h-4 w-4" />
                          </button>
                        ) : null}
                        {!p.isArchived && canArchive ? (
                          <button
                            type="button"
                            onClick={() => setLifecycleTarget({ patient: p, mode: 'archive' })}
                            className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                            title="Archive patient"
                          >
                            <Archive className="h-4 w-4" />
                          </button>
                        ) : null}
                        {p.isArchived && canRestore ? (
                          <button
                            type="button"
                            onClick={() => setLifecycleTarget({ patient: p, mode: 'restore' })}
                            className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50"
                            title="Restore patient"
                          >
                            <RotateCcw className="h-4 w-4" />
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
            <div className="flex flex-col gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <span>
                Page {meta.page} of {meta.totalPages} ({meta.total} patients)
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

      <PatientFormModal
        open={modalOpen}
        patient={editingPatient}
        doctors={doctors}
        onClose={() => setModalOpen(false)}
        onSaved={() => void loadData()}
      />

      <ConfirmDialog
        open={Boolean(lifecycleTarget)}
        title={lifecycleTarget?.mode === 'archive' ? 'Archive Patient Record' : 'Restore Patient Record'}
        description={
          lifecycleTarget?.mode === 'archive'
            ? `Archive "${lifecycleTarget.patient.fullName}" (${lifecycleTarget.patient.patientCode})? Archived patients are hidden from the default active list while preserving historical visits, invoices, and audit logs.`
            : `Restore "${lifecycleTarget?.patient.fullName}" (${lifecycleTarget?.patient.patientCode}) back to active status?`
        }
        confirmLabel={lifecycleTarget?.mode === 'archive' ? 'Archive Patient' : 'Restore Patient'}
        tone={lifecycleTarget?.mode === 'archive' ? 'danger' : 'primary'}
        loading={lifecycleBusy}
        onConfirm={handleConfirmLifecycle}
        onCancel={() => setLifecycleTarget(null)}
      />
    </div>
  );
}
