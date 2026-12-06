import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Lock, Save } from 'lucide-react';
import toast from 'react-hot-toast';
import { hasPermission, useAuthStore } from '../auth/auth.store';
import { ConfirmDialog } from '../../shared/components/ConfirmDialog';
import { ErrorState } from '../../shared/components/ErrorState';
import { LoadingState } from '../../shared/components/LoadingState';
import { StatusBadge } from '../../shared/components/StatusBadge';
import { api } from '../../shared/services/api';
import type {
  ApiResponse,
  PermissionModuleGroup,
  RoleDetail,
  RoleRecord,
} from '../../shared/types/api';
import { getApiErrorMessage } from '../../shared/utils/date';

export function PermissionsPage() {
  const { user } = useAuthStore();
  const canAssign = hasPermission(user, 'roles.assign_permissions');
  const [searchParams, setSearchParams] = useSearchParams();

  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [modules, setModules] = useState<PermissionModuleGroup[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string>(searchParams.get('roleId') ?? '');
  const [selectedRoleDetail, setSelectedRoleDetail] = useState<RoleDetail | null>(null);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());

  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function init() {
      setLoading(true);
      setError(null);
      try {
        const [rolesRes, modsRes] = await Promise.all([
          api.get<ApiResponse<RoleRecord[]>>('/roles'),
          api.get<ApiResponse<PermissionModuleGroup[]>>('/permissions/modules'),
        ]);
        setRoles(rolesRes.data.data);
        setModules(modsRes.data.data);

        const initialRole =
          rolesRes.data.data.find((r) => r.id === searchParams.get('roleId')) ??
          rolesRes.data.data.find((r) => r.slug !== 'SUPER_ADMIN') ??
          rolesRes.data.data[0];

        if (initialRole) {
          setSelectedRoleId(initialRole.id);
        }
      } catch (err) {
        setError(getApiErrorMessage(err, 'Failed to load permissions matrix.'));
      } finally {
        setLoading(false);
      }
    }
    void init();
  }, [searchParams]);

  useEffect(() => {
    if (!selectedRoleId) return;
    async function loadRoleDetail() {
      setDetailLoading(true);
      try {
        const { data } = await api.get<ApiResponse<RoleDetail>>(`/roles/${selectedRoleId}`);
        setSelectedRoleDetail(data.data);
        setCheckedIds(new Set(data.data.permissions.map((p) => p.id)));
      } catch (err) {
        toast.error(getApiErrorMessage(err, 'Failed to load role permissions.'));
      } finally {
        setDetailLoading(false);
      }
    }
    void loadRoleDetail();
  }, [selectedRoleId]);

  const isLocked = !canAssign || selectedRoleDetail?.slug === 'SUPER_ADMIN';

  const isDirty = useMemo(() => {
    if (!selectedRoleDetail) return false;
    const initial = new Set(selectedRoleDetail.permissions.map((p) => p.id));
    if (initial.size !== checkedIds.size) return true;
    for (const id of checkedIds) {
      if (!initial.has(id)) return true;
    }
    return false;
  }, [selectedRoleDetail, checkedIds]);

  const togglePermission = (permId: string) => {
    if (isLocked) return;
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(permId)) next.delete(permId);
      else next.add(permId);
      return next;
    });
  };

  const toggleModuleAll = (group: PermissionModuleGroup) => {
    if (isLocked) return;
    const allChecked = group.permissions.every((p) => checkedIds.has(p.id));
    setCheckedIds((prev) => {
      const next = new Set(prev);
      for (const p of group.permissions) {
        if (allChecked) next.delete(p.id);
        else next.add(p.id);
      }
      return next;
    });
  };

  const handleSave = async () => {
    if (!selectedRoleDetail) return;
    setSaving(true);
    try {
      const { data } = await api.put<ApiResponse<RoleDetail>>(
        `/roles/${selectedRoleDetail.id}/permissions`,
        { permissionIds: Array.from(checkedIds) },
      );
      setSelectedRoleDetail(data.data);
      setCheckedIds(new Set(data.data.permissions.map((p) => p.id)));
      setConfirmOpen(false);
      toast.success(`Permissions updated for ${data.data.name}.`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to save permission changes.'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <LoadingState label="Loading permission matrix..." />;
  if (error) return <ErrorState message={error} onRetry={() => window.location.reload()} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Permission Management</h1>
          <p className="mt-1 text-sm text-slate-500">
            Assign or revoke module permissions per role. Changes apply on subsequent API requests.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={selectedRoleId}
            onChange={(e) => {
              setSelectedRoleId(e.target.value);
              setSearchParams({ roleId: e.target.value });
            }}
            className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-800 focus:border-teal-500 focus:outline-none"
          >
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} ({r.slug})
              </option>
            ))}
          </select>

          {canAssign && selectedRoleDetail?.slug !== 'SUPER_ADMIN' ? (
            <button
              type="button"
              disabled={!isDirty || detailLoading}
              onClick={() => setConfirmOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              Save Changes
            </button>
          ) : null}
        </div>
      </div>

      {selectedRoleDetail?.slug === 'SUPER_ADMIN' ? (
        <div className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <Lock className="h-4 w-4 shrink-0" />
          <span>
            The <strong>Super Admin</strong> role retains all system permissions and cannot be reduced.
          </span>
        </div>
      ) : null}

      {detailLoading ? (
        <LoadingState label="Loading role permissions..." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {modules.map((group) => {
            const checkedCount = group.permissions.filter((p) => checkedIds.has(p.id)).length;
            const allChecked = checkedCount === group.permissions.length;
            return (
              <div
                key={group.module}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
              >
                <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-bold uppercase tracking-wide text-slate-800">
                      {group.module}
                    </h2>
                    <StatusBadge variant="slate">
                      {checkedCount}/{group.permissions.length}
                    </StatusBadge>
                  </div>
                  {!isLocked ? (
                    <button
                      type="button"
                      onClick={() => toggleModuleAll(group)}
                      className="text-xs font-semibold text-teal-700 hover:text-teal-800"
                    >
                      {allChecked ? 'Clear all' : 'Select all'}
                    </button>
                  ) : null}
                </div>

                <div className="space-y-2.5">
                  {group.permissions.map((perm) => {
                    const checked = checkedIds.has(perm.id);
                    return (
                      <label
                        key={perm.id}
                        className={`flex items-start gap-3 rounded-xl border p-2.5 transition ${
                          checked
                            ? 'border-teal-200 bg-teal-50/40'
                            : 'border-slate-100 hover:bg-slate-50'
                        } ${isLocked ? 'cursor-default opacity-80' : 'cursor-pointer'}`}
                      >
                        <input
                          type="checkbox"
                          disabled={isLocked}
                          checked={checked}
                          onChange={() => togglePermission(perm.id)}
                          className="mt-0.5 rounded border-slate-300 text-teal-600"
                        />
                        <div>
                          <div className="font-mono text-xs font-semibold text-slate-800">
                            {perm.permissionKey}
                          </div>
                          {perm.description ? (
                            <div className="text-xs text-slate-500">{perm.description}</div>
                          ) : null}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title="Confirm Permission Update"
        description={`Apply ${checkedIds.size} selected permissions to role "${selectedRoleDetail?.name}"? Active users with this role will receive the updated permissions on their next request.`}
        confirmLabel="Apply Permissions"
        loading={saving}
        onConfirm={handleSave}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
