import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Edit2,
  Plus,
  Search,
  Shield,
  UserCheck,
  UserX,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { hasPermission, useAuthStore } from '../auth/auth.store';
import { ConfirmDialog } from '../../shared/components/ConfirmDialog';
import { EmptyState } from '../../shared/components/EmptyState';
import { ErrorState } from '../../shared/components/ErrorState';
import { LoadingState } from '../../shared/components/LoadingState';
import { Modal } from '../../shared/components/Modal';
import { StatusBadge } from '../../shared/components/StatusBadge';
import { api } from '../../shared/services/api';
import type {
  ApiResponse,
  PaginationMeta,
  RoleRecord,
  UserRecord,
} from '../../shared/types/api';
import { formatDateTimeIST, getApiErrorMessage } from '../../shared/utils/date';

interface UserFormState {
  fullName: string;
  email: string;
  phone: string;
  password: string;
  isActive: boolean;
  isVerified: boolean;
  roleIds: string[];
  includeDoctorProfile: boolean;
  doctorCode: string;
  specialization: string;
  qualification: string;
  registrationNumber: string;
}

const INITIAL_FORM: UserFormState = {
  fullName: '',
  email: '',
  phone: '',
  password: '',
  isActive: true,
  isVerified: false,
  roleIds: [],
  includeDoctorProfile: false,
  doctorCode: '',
  specialization: '',
  qualification: '',
  registrationNumber: '',
};

export function UsersPage() {
  const { user: currentUser } = useAuthStore();
  const canCreate = hasPermission(currentUser, 'users.create');
  const canUpdate = hasPermission(currentUser, 'users.update');
  const canActivate = hasPermission(currentUser, 'users.activate');
  const canDeactivate = hasPermission(currentUser, 'users.deactivate');

  const [users, setUsers] = useState<UserRecord[]>([]);
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [roleFilter, setRoleFilter] = useState('');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRecord | null>(null);
  const [form, setForm] = useState<UserFormState>(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);

  const [rolesModalUser, setRolesModalUser] = useState<UserRecord | null>(null);
  const [selectedRoleIds, setSelectedRoleIds] = useState<string[]>([]);

  const [statusConfirmUser, setStatusConfirmUser] = useState<UserRecord | null>(null);
  const [statusSubmitting, setStatusSubmitting] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [usersRes, rolesRes] = await Promise.all([
        api.get<ApiResponse<UserRecord[], PaginationMeta>>('/users', {
          params: {
            page,
            limit: 15,
            search: search.trim() || undefined,
            status: statusFilter,
            roleSlug: roleFilter || undefined,
          },
        }),
        api.get<ApiResponse<RoleRecord[]>>('/roles').catch(() => null),
      ]);
      setUsers(usersRes.data.data);
      setMeta(usersRes.data.meta);
      if (rolesRes) {
        setRoles(rolesRes.data.data);
      }
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to fetch users.'));
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, roleFilter]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openCreateModal = () => {
    setEditingUser(null);
    const doctorRole = roles.find((r) => r.slug === 'DOCTOR');
    setForm({
      ...INITIAL_FORM,
      roleIds: doctorRole ? [doctorRole.id] : [],
      includeDoctorProfile: Boolean(doctorRole),
    });
    setFormOpen(true);
  };

  const openEditModal = (target: UserRecord) => {
    setEditingUser(target);
    setForm({
      fullName: target.fullName,
      email: target.email,
      phone: target.phone ?? '',
      password: '',
      isActive: target.isActive,
      isVerified: target.isVerified,
      roleIds: target.roles.map((r) => r.id),
      includeDoctorProfile: Boolean(target.doctorProfile),
      doctorCode: target.doctorProfile?.doctorCode ?? '',
      specialization: target.doctorProfile?.specialization ?? '',
      qualification: target.doctorProfile?.qualification ?? '',
      registrationNumber: target.doctorProfile?.registrationNumber ?? '',
    });
    setFormOpen(true);
  };

  const handleFormSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const doctorProfilePayload = form.includeDoctorProfile
        ? {
            doctorCode: form.doctorCode.trim(),
            specialization: form.specialization.trim() || null,
            qualification: form.qualification.trim() || null,
            registrationNumber: form.registrationNumber.trim() || null,
          }
        : undefined;

      if (editingUser) {
        await api.patch(`/users/${editingUser.id}`, {
          fullName: form.fullName.trim(),
          email: form.email.trim(),
          phone: form.phone.trim() || null,
          isVerified: form.isVerified,
          doctorProfile: doctorProfilePayload,
        });
        toast.success('User updated successfully.');
      } else {
        await api.post('/users', {
          fullName: form.fullName.trim(),
          email: form.email.trim(),
          phone: form.phone.trim() || null,
          password: form.password,
          isActive: form.isActive,
          isVerified: form.isVerified,
          roleIds: form.roleIds,
          doctorProfile: doctorProfilePayload ?? null,
        });
        toast.success('User created successfully.');
      }
      setFormOpen(false);
      await loadData();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to save user.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveRoles = async () => {
    if (!rolesModalUser) return;
    if (selectedRoleIds.length === 0) {
      toast.error('Select at least one role.');
      return;
    }
    setSubmitting(true);
    try {
      await api.put(`/users/${rolesModalUser.id}/roles`, { roleIds: selectedRoleIds });
      toast.success('User roles updated.');
      setRolesModalUser(null);
      await loadData();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to update roles.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmStatusChange = async () => {
    if (!statusConfirmUser) return;
    setStatusSubmitting(true);
    try {
      const nextActive = !statusConfirmUser.isActive;
      await api.patch(`/users/${statusConfirmUser.id}/status`, { isActive: nextActive });
      toast.success(nextActive ? 'Account activated.' : 'Account deactivated.');
      setStatusConfirmUser(null);
      await loadData();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Unable to update account status.'));
    } finally {
      setStatusSubmitting(false);
    }
  };

  const toggleCreateRole = (roleId: string) => {
    setForm((prev) => {
      const next = prev.roleIds.includes(roleId)
        ? prev.roleIds.filter((id) => id !== roleId)
        : [...prev.roleIds, roleId];
      const doctorRole = roles.find((r) => r.slug === 'DOCTOR');
      const hasDoctor = doctorRole ? next.includes(doctorRole.id) : prev.includeDoctorProfile;
      return { ...prev, roleIds: next, includeDoctorProfile: hasDoctor };
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">User Management</h1>
          <p className="mt-1 text-sm text-slate-500">
            Manage administrator and doctor accounts, roles, and activation status.
          </p>
        </div>
        {canCreate ? (
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-teal-700"
          >
            <Plus className="h-4 w-4" />
            New User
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
            placeholder="Search by name, email, phone, or doctor code..."
            className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-sm focus:border-teal-500 focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as 'all' | 'active' | 'inactive');
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none"
        >
          <option value="all">All Statuses</option>
          <option value="active">Active Only</option>
          <option value="inactive">Inactive Only</option>
        </select>
        <select
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none"
        >
          <option value="">All Roles</option>
          {roles.map((r) => (
            <option key={r.id} value={r.slug}>
              {r.name}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <LoadingState label="Loading users..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : users.length === 0 ? (
        <EmptyState
          title="No matching users"
          description="Adjust your search filters or create a new user account."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">User</th>
                  <th className="px-5 py-3.5">Roles</th>
                  <th className="px-5 py-3.5">Doctor Profile</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Last Login (IST)</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => {
                  const canToggle = u.isActive ? canDeactivate : canActivate;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-3.5">
                        <div className="font-semibold text-slate-900">{u.fullName}</div>
                        <div className="text-xs text-slate-500">{u.email}</div>
                        {u.phone ? <div className="text-xs text-slate-400">{u.phone}</div> : null}
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex flex-wrap gap-1.5">
                          {u.roles.map((r) => (
                            <StatusBadge key={r.id} variant={r.slug === 'SUPER_ADMIN' ? 'amber' : 'sky'}>
                              {r.name}
                            </StatusBadge>
                          ))}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-600">
                        {u.doctorProfile ? (
                          <div>
                            <div className="font-mono font-semibold text-slate-800">
                              {u.doctorProfile.doctorCode}
                            </div>
                            <div>{u.doctorProfile.specialization || 'General'}</div>
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <StatusBadge variant={u.isActive ? 'emerald' : 'rose'}>
                          {u.isActive ? 'Active' : 'Inactive'}
                        </StatusBadge>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-600">
                        {formatDateTimeIST(u.lastLoginAt)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {canUpdate ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(u)}
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                                title="Edit user"
                              >
                                <Edit2 className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setRolesModalUser(u);
                                  setSelectedRoleIds(u.roles.map((r) => r.id));
                                }}
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-sky-700"
                                title="Assign roles"
                              >
                                <Shield className="h-4 w-4" />
                              </button>
                            </>
                          ) : null}
                          {canToggle ? (
                            <button
                              type="button"
                              onClick={() => setStatusConfirmUser(u)}
                              className={`rounded-lg p-1.5 ${
                                u.isActive
                                  ? 'text-rose-600 hover:bg-rose-50'
                                  : 'text-emerald-600 hover:bg-emerald-50'
                              }`}
                              title={u.isActive ? 'Deactivate user' : 'Activate user'}
                            >
                              {u.isActive ? (
                                <UserX className="h-4 w-4" />
                              ) : (
                                <UserCheck className="h-4 w-4" />
                              )}
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {meta && meta.totalPages > 1 ? (
            <div className="flex flex-col gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <span>
                Page {meta.page} of {meta.totalPages} ({meta.total} total)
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
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingUser ? 'Edit User Account' : 'Create User Account'}
        subtitle={
          editingUser
            ? `Updating ${editingUser.email}`
            : 'Provision a new administrator, doctor, or staff account.'
        }
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleFormSubmit} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Full Name</label>
              <input
                type="text"
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Email</label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Phone</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+91..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>
            {!editingUser ? (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Initial Password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
                />
              </div>
            ) : null}
          </div>

          {!editingUser ? (
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-600">
                Assign Roles
              </label>
              <div className="flex flex-wrap gap-2">
                {roles.map((r) => {
                  const selected = form.roleIds.includes(r.id);
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => toggleCreateRole(r.id)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                        selected
                          ? 'border-teal-600 bg-teal-50 text-teal-800'
                          : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {selected ? <CheckCircle2 className="h-3.5 w-3.5" /> : null}
                      {r.name}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div className="flex items-center gap-6 pt-1">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={form.isVerified}
                onChange={(e) => setForm({ ...form, isVerified: e.target.checked })}
                className="rounded border-slate-300 text-teal-600"
              />
              Verified account
            </label>
            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={form.includeDoctorProfile}
                onChange={(e) => setForm({ ...form, includeDoctorProfile: e.target.checked })}
                className="rounded border-slate-300 text-teal-600"
              />
              Include Doctor Profile
            </label>
          </div>

          {form.includeDoctorProfile ? (
            <div className="space-y-3 rounded-xl border border-teal-100 bg-teal-50/40 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-teal-800">
                Doctor Profile Details
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Doctor Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.doctorCode}
                    onChange={(e) => setForm({ ...form, doctorCode: e.target.value })}
                    placeholder="DOC-0002"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm focus:border-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Specialization
                  </label>
                  <input
                    type="text"
                    value={form.specialization}
                    onChange={(e) => setForm({ ...form, specialization: e.target.value })}
                    placeholder="Cardiology"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm focus:border-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Qualification
                  </label>
                  <input
                    type="text"
                    value={form.qualification}
                    onChange={(e) => setForm({ ...form, qualification: e.target.value })}
                    placeholder="MBBS, MD"
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm focus:border-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Registration Number
                  </label>
                  <input
                    type="text"
                    value={form.registrationNumber}
                    onChange={(e) => setForm({ ...form, registrationNumber: e.target.value })}
                    className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm focus:border-teal-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          ) : null}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
            >
              {submitting ? 'Saving...' : editingUser ? 'Save Changes' : 'Create User'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(rolesModalUser)}
        onClose={() => setRolesModalUser(null)}
        title="Assign Roles"
        subtitle={rolesModalUser ? `Managing roles for ${rolesModalUser.fullName}` : ''}
      >
        <div className="space-y-3">
          {roles.map((r) => {
            const checked = selectedRoleIds.includes(r.id);
            return (
              <label
                key={r.id}
                className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3 hover:bg-slate-50"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() =>
                    setSelectedRoleIds((prev) =>
                      prev.includes(r.id) ? prev.filter((id) => id !== r.id) : [...prev, r.id],
                    )
                  }
                  className="mt-1 rounded border-slate-300 text-teal-600"
                />
                <div>
                  <div className="text-sm font-semibold text-slate-900">{r.name}</div>
                  <div className="text-xs text-slate-500">{r.description || r.slug}</div>
                </div>
              </label>
            );
          })}
        </div>
        <div className="mt-6 flex justify-end gap-3">
          <button
            type="button"
            onClick={() => setRolesModalUser(null)}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={handleSaveRoles}
            className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
          >
            {submitting ? 'Saving...' : 'Update Roles'}
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(statusConfirmUser)}
        title={statusConfirmUser?.isActive ? 'Deactivate Account' : 'Activate Account'}
        description={
          statusConfirmUser?.isActive
            ? `Deactivating ${statusConfirmUser.fullName} immediately revokes active sessions and prevents login while preserving historical records.`
            : `Activate ${statusConfirmUser?.fullName}'s account so they can sign in again?`
        }
        confirmLabel={statusConfirmUser?.isActive ? 'Deactivate' : 'Activate'}
        tone={statusConfirmUser?.isActive ? 'danger' : 'primary'}
        loading={statusSubmitting}
        onConfirm={handleConfirmStatusChange}
        onCancel={() => setStatusConfirmUser(null)}
      />
    </div>
  );
}
