import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Edit2, KeyRound, Lock, Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { hasPermission, useAuthStore } from '../auth/auth.store';
import { ConfirmDialog } from '../../shared/components/ConfirmDialog';
import { EmptyState } from '../../shared/components/EmptyState';
import { ErrorState } from '../../shared/components/ErrorState';
import { LoadingState } from '../../shared/components/LoadingState';
import { Modal } from '../../shared/components/Modal';
import { StatusBadge } from '../../shared/components/StatusBadge';
import { api } from '../../shared/services/api';
import type { ApiResponse, RoleRecord } from '../../shared/types/api';
import { getApiErrorMessage } from '../../shared/utils/date';

export function RolesPage() {
  const { user } = useAuthStore();
  const canCreate = hasPermission(user, 'roles.create');
  const canUpdate = hasPermission(user, 'roles.update');
  const canDelete = hasPermission(user, 'roles.delete');
  const canAssignPerms = hasPermission(user, 'roles.assign_permissions');

  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleRecord | null>(null);
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<RoleRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadRoles = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get<ApiResponse<RoleRecord[]>>('/roles');
      setRoles(data.data);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load roles.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRoles();
  }, []);

  const openCreate = () => {
    setEditingRole(null);
    setName('');
    setSlug('');
    setDescription('');
    setModalOpen(true);
  };

  const openEdit = (role: RoleRecord) => {
    setEditingRole(role);
    setName(role.name);
    setSlug(role.slug);
    setDescription(role.description ?? '');
    setModalOpen(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      if (editingRole) {
        await api.patch(`/roles/${editingRole.id}`, {
          name: name.trim(),
          description: description.trim() || null,
        });
        toast.success('Role updated.');
      } else {
        await api.post('/roles', {
          name: name.trim(),
          slug: slug.trim() ? slug.trim().toUpperCase() : undefined,
          description: description.trim() || null,
        });
        toast.success('Custom role created.');
      }
      setModalOpen(false);
      await loadRoles();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to save role.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.delete(`/roles/${deleteTarget.id}`);
      toast.success('Role deleted.');
      setDeleteTarget(null);
      await loadRoles();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to delete role.'));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Role Management</h1>
          <p className="mt-1 text-sm text-slate-500">
            Configure system and custom roles. System roles are protected from modification or deletion.
          </p>
        </div>
        {canCreate ? (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-teal-700"
          >
            <Plus className="h-4 w-4" />
            Create Custom Role
          </button>
        ) : null}
      </div>

      {loading ? (
        <LoadingState label="Loading roles..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadRoles} />
      ) : roles.length === 0 ? (
        <EmptyState title="No roles found" description="Create a role to start assigning permissions." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {roles.map((role) => (
            <div
              key={role.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">{role.name}</h2>
                    <p className="font-mono text-xs text-slate-400">{role.slug}</p>
                  </div>
                  <StatusBadge variant={role.isSystemRole ? 'amber' : 'sky'}>
                    {role.isSystemRole ? (
                      <>
                        <Lock className="h-3 w-3" /> System
                      </>
                    ) : (
                      'Custom'
                    )}
                  </StatusBadge>
                </div>

                <p className="mt-3 text-sm text-slate-600">
                  {role.description || 'No description provided.'}
                </p>
              </div>

              <div className="mt-5 border-t border-slate-100 pt-4">
                <div className="mb-3 flex items-center justify-between text-xs text-slate-500">
                  <span>{role.permissionCount} permissions</span>
                  <span>{role.userCount} assigned users</span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  {canAssignPerms ? (
                    <Link
                      to={`/permissions?roleId=${role.id}`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      Permissions
                    </Link>
                  ) : (
                    <span />
                  )}

                  {!role.isSystemRole ? (
                    <div className="flex items-center gap-1">
                      {canUpdate ? (
                        <button
                          type="button"
                          onClick={() => openEdit(role)}
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                          title="Edit role"
                        >
                          <Edit2 className="h-4 w-4" />
                        </button>
                      ) : null}
                      {canDelete ? (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(role)}
                          className="rounded-lg p-1.5 text-rose-600 hover:bg-rose-50"
                          title="Delete role"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingRole ? 'Edit Custom Role' : 'Create Custom Role'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Role Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Clinic Receptionist"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>
          {!editingRole ? (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Slug (optional, auto-generated if blank)
              </label>
              <input
                type="text"
                value={slug}
                onChange={(e) => setSlug(e.target.value.toUpperCase())}
                placeholder="CLINIC_RECEPTIONIST"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>
          ) : null}
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Description</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingRole ? 'Save Changes' : 'Create Role'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Custom Role"
        description={`Are you sure you want to delete "${deleteTarget?.name}"? Roles currently assigned to users cannot be deleted.`}
        confirmLabel="Delete Role"
        tone="danger"
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
