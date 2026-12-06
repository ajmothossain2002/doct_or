import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, Shield, Stethoscope, User } from 'lucide-react';
import toast from 'react-hot-toast';
import { StatusBadge } from '../../shared/components/StatusBadge';
import { formatDateTimeIST, getApiErrorMessage } from '../../shared/utils/date';
import { changePasswordApi } from './auth.api';
import { useAuthStore } from './auth.store';

export function ProfilePage() {
  const navigate = useNavigate();
  const { user, clearSession } = useAuthStore();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);

  if (!user) return null;

  const handlePasswordChange = async (e: FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('New password and confirmation do not match.');
      return;
    }

    setSaving(true);
    try {
      await changePasswordApi(currentPassword, newPassword);
      toast.success('Password changed. Please sign in with your new password.');
      clearSession();
      navigate('/login', { replace: true });
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to change password.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My Profile</h1>
        <p className="mt-1 text-sm text-slate-500">
          Review your account identity, assigned roles, and update your password.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-4 border-b border-slate-100 pb-5">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <User className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-semibold text-slate-900">{user.fullName}</h2>
              <p className="text-sm text-slate-500">{user.email}</p>
            </div>
          </div>

          <dl className="mt-5 space-y-3 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Status</dt>
              <dd>
                <StatusBadge variant={user.isActive ? 'emerald' : 'rose'}>
                  {user.isActive ? 'Active' : 'Inactive'}
                </StatusBadge>
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Phone</dt>
              <dd className="font-medium text-slate-800">{user.phone || '—'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Last Login (IST)</dt>
              <dd className="font-medium text-slate-800">{formatDateTimeIST(user.lastLoginAt)}</dd>
            </div>
            <div className="flex items-start justify-between gap-4">
              <dt className="text-slate-500">Assigned Roles</dt>
              <dd className="flex flex-wrap justify-end gap-1.5">
                {user.roles.map((r) => (
                  <StatusBadge key={r.id} variant="sky">
                    <Shield className="h-3 w-3" />
                    {r.name}
                  </StatusBadge>
                ))}
              </dd>
            </div>
          </dl>

          {user.doctorProfile ? (
            <div className="mt-6 rounded-xl border border-teal-100 bg-teal-50/50 p-4">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-teal-800">
                <Stethoscope className="h-4 w-4" />
                Doctor Profile
              </div>
              <dl className="space-y-1.5 text-sm">
                <div className="flex justify-between">
                  <dt className="text-slate-500">Doctor Code</dt>
                  <dd className="font-mono font-medium text-slate-800">{user.doctorProfile.doctorCode}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Specialization</dt>
                  <dd className="text-slate-800">{user.doctorProfile.specialization || '—'}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Qualification</dt>
                  <dd className="text-slate-800">{user.doctorProfile.qualification || '—'}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-500">Registration No.</dt>
                  <dd className="text-slate-800">{user.doctorProfile.registrationNumber || '—'}</dd>
                </div>
              </dl>
            </div>
          ) : null}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="mb-5 flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-teal-600" />
            <h2 className="text-lg font-semibold text-slate-900">Change Password</h2>
          </div>

          <form onSubmit={handlePasswordChange} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Current Password
              </label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-teal-500 focus:ring-2 focus:ring-teal-500/15 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                New Password
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                minLength={8}
                required
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-teal-500 focus:ring-2 focus:ring-teal-500/15 focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
                Confirm New Password
              </label>
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                minLength={8}
                required
                className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-teal-500 focus:ring-2 focus:ring-teal-500/15 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-teal-700 disabled:opacity-60"
            >
              {saving ? 'Updating Password...' : 'Update Password'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
