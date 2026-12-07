import { useCallback, useEffect, useState } from 'react';
import {
  BriefcaseMedical,
  Edit2,
  Plus,
  RotateCcw,
  Search,
  Trash2,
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
  ServiceRecord,
  ServiceSortBy,
  ServiceStatusFilter,
  SortOrder,
  UserRecord,
} from '../../shared/types/api';
import { formatDateIST, getApiErrorMessage } from '../../shared/utils/date';
import { hasAnyPermission, hasPermission, useAuthStore } from '../auth/auth.store';
import { listAssignableDoctorsApi } from '../patients/patients.api';
import { ServiceFormModal } from './ServiceFormModal';
import { deleteServiceApi, listServicesApi, restoreServiceApi } from './services.api';

export function ServicesPage() {
  const { user } = useAuthStore();
  const canCreate = hasPermission(user, 'services.create');
  const canUpdate = hasPermission(user, 'services.update');
  const canDelete = hasPermission(user, 'services.delete');
  const canRestore = hasPermission(user, 'services.restore');
  const isAdminScope = hasAnyPermission(user, ['services.view_all', 'users.view']);
  const canViewDeleted = isAdminScope || canRestore;
  const canFetchDoctors = hasPermission(user, 'users.view');

  const [services, setServices] = useState<ServiceRecord[]>([]);
  const [doctors, setDoctors] = useState<UserRecord[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<ServiceStatusFilter>('active');
  const [doctorFilter, setDoctorFilter] = useState('');
  const [sortBy, setSortBy] = useState<ServiceSortBy>('updated_at');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingService, setEditingService] = useState<ServiceRecord | null>(null);

  const [lifecycleTarget, setLifecycleTarget] = useState<{
    service: ServiceRecord;
    mode: 'delete' | 'restore';
  } | null>(null);
  const [lifecycleBusy, setLifecycleBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [svcRes, docs] = await Promise.all([
        listServicesApi({
          page,
          limit: 15,
          search: search.trim() || undefined,
          status: canViewDeleted ? statusFilter : 'active',
          doctorId: isAdminScope && doctorFilter ? doctorFilter : undefined,
          sortBy,
          sortOrder,
        }),
        canFetchDoctors ? listAssignableDoctorsApi().catch(() => []) : Promise.resolve([]),
      ]);
      setServices(svcRes.data);
      setMeta(svcRes.meta);
      setDoctors(docs);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to fetch services.'));
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, doctorFilter, sortBy, sortOrder, canViewDeleted, isAdminScope, canFetchDoctors]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleConfirmLifecycle = async () => {
    if (!lifecycleTarget) return;
    setLifecycleBusy(true);
    try {
      if (lifecycleTarget.mode === 'delete') {
        await deleteServiceApi(lifecycleTarget.service.id);
        toast.success(`Service "${lifecycleTarget.service.name}" deleted.`);
      } else {
        await restoreServiceApi(lifecycleTarget.service.id);
        toast.success(`Service "${lifecycleTarget.service.name}" restored.`);
      }
      setLifecycleTarget(null);
      await loadData();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to update service status.'));
    } finally {
      setLifecycleBusy(false);
    }
  };

  const canModifyRow = (svc: ServiceRecord) => isAdminScope || svc.doctorId === user?.id;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Services Catalog</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage billable clinic services with daily pricing (INR) to select on patient invoices.
          </p>
        </div>

        {canCreate ? (
          <button
            type="button"
            onClick={() => {
              setEditingService(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-teal-700"
          >
            <Plus className="h-4 w-4" />
            Add Service
          </button>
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
            placeholder="Search by service name, code, or description..."
            className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm focus:border-teal-500 focus:outline-none"
          />
        </div>

        {canViewDeleted ? (
          <select
            value={statusFilter}
            onChange={(e) => {
              setPage(1);
              setStatusFilter(e.target.value as ServiceStatusFilter);
            }}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none sm:w-auto"
          >
            <option value="active">Active Services</option>
            <option value="deleted">Deleted Services</option>
            <option value="all">All Services</option>
          </select>
        ) : null}

        {isAdminScope ? (
          <select
            value={doctorFilter}
            onChange={(e) => {
              setPage(1);
              setDoctorFilter(e.target.value);
            }}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none sm:w-auto"
          >
            <option value="">All Scopes</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.fullName}
              </option>
            ))}
          </select>
        ) : null}

        <select
          value={`${sortBy}:${sortOrder}`}
          onChange={(e) => {
            const [nextSort, nextOrder] = e.target.value.split(':') as [ServiceSortBy, SortOrder];
            setPage(1);
            setSortBy(nextSort);
            setSortOrder(nextOrder);
          }}
          className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm sm:w-auto"
        >
          <option value="updated_at:desc">Recently Updated</option>
          <option value="name:asc">Name (A–Z)</option>
          <option value="price_per_day:asc">Price / Day (Low–High)</option>
          <option value="price_per_day:desc">Price / Day (High–Low)</option>
        </select>

        {(search || statusFilter !== 'active' || doctorFilter) ? (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setStatusFilter('active');
              setDoctorFilter('');
              setPage(1);
            }}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
          >
            <X className="h-3.5 w-3.5" />
            Clear
          </button>
        ) : null}
      </div>

      {loading ? (
        <LoadingState label="Loading services..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : services.length === 0 ? (
        <EmptyState
          title="No services found"
          description="Add billable services with daily prices to reuse them across patient invoices."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Code</th>
                  <th className="px-4 py-3">Service Name</th>
                  <th className="px-4 py-3 text-right">Price / Day</th>
                  <th className="px-4 py-3">Scope</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Updated</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {services.map((svc) => (
                  <tr key={svc.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                      <span className="inline-flex items-center gap-1.5">
                        <BriefcaseMedical className="h-3.5 w-3.5 text-teal-600" />
                        {svc.serviceCode}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{svc.name}</div>
                      {svc.description ? (
                        <div className="max-w-md truncate text-xs text-slate-500">
                          {svc.description}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900">
                      INR {svc.pricePerDay}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {svc.doctorName || 'Clinic-Wide'}
                    </td>
                    <td className="px-4 py-3">
                      {svc.isDeleted ? (
                        <StatusBadge variant="rose">Deleted</StatusBadge>
                      ) : svc.isActive ? (
                        <StatusBadge variant="emerald">Active</StatusBadge>
                      ) : (
                        <StatusBadge variant="amber">Inactive</StatusBadge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {formatDateIST(svc.updatedAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {!svc.isDeleted && canUpdate && canModifyRow(svc) ? (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingService(svc);
                              setModalOpen(true);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                            Edit
                          </button>
                        ) : null}

                        {!svc.isDeleted && canDelete && canModifyRow(svc) ? (
                          <button
                            type="button"
                            onClick={() => setLifecycleTarget({ service: svc, mode: 'delete' })}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Delete
                          </button>
                        ) : null}

                        {svc.isDeleted && canRestore && canModifyRow(svc) ? (
                          <button
                            type="button"
                            onClick={() => setLifecycleTarget({ service: svc, mode: 'restore' })}
                            className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Restore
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
                Page {meta.page} of {meta.totalPages} ({meta.total} services)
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

      <ServiceFormModal
        open={modalOpen}
        service={editingService}
        doctors={doctors}
        onClose={() => setModalOpen(false)}
        onSaved={() => void loadData()}
      />

      <ConfirmDialog
        open={Boolean(lifecycleTarget)}
        title={lifecycleTarget?.mode === 'delete' ? 'Delete Service' : 'Restore Service'}
        description={
          lifecycleTarget?.mode === 'delete'
            ? `Delete "${lifecycleTarget.service.name}" (${lifecycleTarget.service.serviceCode})? It will no longer appear for new invoices while preserving all historical invoices.`
            : `Restore "${lifecycleTarget?.service.name}" (${lifecycleTarget?.service.serviceCode}) back to active status?`
        }
        confirmLabel={lifecycleTarget?.mode === 'delete' ? 'Delete Service' : 'Restore Service'}
        tone={lifecycleTarget?.mode === 'delete' ? 'danger' : 'primary'}
        loading={lifecycleBusy}
        onConfirm={handleConfirmLifecycle}
        onCancel={() => setLifecycleTarget(null)}
      />
    </div>
  );
}
