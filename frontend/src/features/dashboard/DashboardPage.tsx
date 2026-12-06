import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  CalendarDays,
  FileText,
  KeyRound,
  Shield,
  Stethoscope,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { hasPermission, useAuthStore } from '../auth/auth.store';
import { EmptyState } from '../../shared/components/EmptyState';
import { ErrorState } from '../../shared/components/ErrorState';
import { LoadingState } from '../../shared/components/LoadingState';
import { StatusBadge } from '../../shared/components/StatusBadge';
import { api } from '../../shared/services/api';
import type { ApiResponse, DashboardSummary } from '../../shared/types/api';
import { getApiErrorMessage } from '../../shared/utils/date';

export function DashboardPage() {
  const { user } = useAuthStore();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSummary = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get<ApiResponse<DashboardSummary>>('/dashboard/summary');
      setSummary(data.data);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load dashboard summary.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSummary();
  }, []);

  if (loading) return <LoadingState label="Loading dashboard..." />;
  if (error) return <ErrorState message={error} onRetry={loadSummary} />;
  if (!summary) return null;

  const admin = summary.adminSummary;
  const doc = summary.doctorSummary;

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Welcome back, {user?.fullName}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {admin
              ? 'System administration overview and practice health.'
              : 'Your clinical workspace and upcoming schedule overview.'}
          </p>
        </div>
        {user?.doctorProfile ? (
          <div className="inline-flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-800">
            <Stethoscope className="h-4 w-4" />
            <span>
              {user.doctorProfile.doctorCode}
              {user.doctorProfile.specialization ? ` · ${user.doctorProfile.specialization}` : ''}
            </span>
          </div>
        ) : null}
      </div>

      {admin ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Total Users
                </span>
                <Users className="h-5 w-5 text-sky-600" />
              </div>
              <p className="mt-3 text-3xl font-bold text-slate-900">{admin.totalUsers}</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Active Users
                </span>
                <UserCheck className="h-5 w-5 text-emerald-600" />
              </div>
              <p className="mt-3 text-3xl font-bold text-slate-900">{admin.activeUsers}</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Inactive Users
                </span>
                <UserX className="h-5 w-5 text-rose-600" />
              </div>
              <p className="mt-3 text-3xl font-bold text-slate-900">{admin.inactiveUsers}</p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Audit Events (24h)
                </span>
                <Activity className="h-5 w-5 text-teal-600" />
              </div>
              <p className="mt-3 text-3xl font-bold text-slate-900">{admin.recentAuditEvents24h}</p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {hasPermission(user, 'users.view') ? (
              <Link
                to="/users"
                className="group rounded-2xl border border-slate-200 bg-white p-5 transition hover:border-teal-300 hover:shadow-md"
              >
                <Users className="h-6 w-6 text-teal-600" />
                <h2 className="mt-3 font-semibold text-slate-900 group-hover:text-teal-700">
                  User Management
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Create accounts, assign roles, and activate/deactivate access.
                </p>
              </Link>
            ) : null}

            {hasPermission(user, 'roles.view') ? (
              <Link
                to="/roles"
                className="group rounded-2xl border border-slate-200 bg-white p-5 transition hover:border-teal-300 hover:shadow-md"
              >
                <Shield className="h-6 w-6 text-sky-600" />
                <h2 className="mt-3 font-semibold text-slate-900 group-hover:text-teal-700">
                  Role Management
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Manage {admin.totalRoles} configured system and custom roles.
                </p>
              </Link>
            ) : null}

            {hasPermission(user, 'roles.assign_permissions') ? (
              <Link
                to="/permissions"
                className="group rounded-2xl border border-slate-200 bg-white p-5 transition hover:border-teal-300 hover:shadow-md"
              >
                <KeyRound className="h-6 w-6 text-amber-600" />
                <h2 className="mt-3 font-semibold text-slate-900 group-hover:text-teal-700">
                  Permission Matrix
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Grant or revoke module permissions per role dynamically.
                </p>
              </Link>
            ) : null}

            {hasPermission(user, 'audit.view') ? (
              <Link
                to="/audit-logs"
                className="group rounded-2xl border border-slate-200 bg-white p-5 transition hover:border-teal-300 hover:shadow-md"
              >
                <FileText className="h-6 w-6 text-indigo-600" />
                <h2 className="mt-3 font-semibold text-slate-900 group-hover:text-teal-700">
                  Audit Logs
                </h2>
                <p className="mt-1 text-xs text-slate-500">
                  Inspect append-only authentication, RBAC, and user history.
                </p>
              </Link>
            ) : null}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Registered Doctors ({admin.totalDoctors})
                </h2>
                <p className="text-xs text-slate-500">
                  Active and inactive practitioners configured in the system.
                </p>
              </div>
              {hasPermission(user, 'users.view') ? (
                <Link
                  to="/users"
                  className="text-xs font-semibold text-teal-700 hover:text-teal-800"
                >
                  Manage in Users →
                </Link>
              ) : null}
            </div>

            {admin.doctors.length === 0 ? (
              <EmptyState
                title="No doctors registered yet"
                description="Create a user account with the Doctor role in User Management."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-100 text-xs font-semibold uppercase tracking-wide text-slate-500">
                      <th className="py-3 pr-4">Doctor</th>
                      <th className="py-3 pr-4">Code</th>
                      <th className="py-3 pr-4">Specialization</th>
                      <th className="py-3 pr-4">Qualification</th>
                      <th className="py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {admin.doctors.map((d) => (
                      <tr key={d.userId}>
                        <td className="py-3 pr-4">
                          <div className="font-medium text-slate-900">{d.fullName}</div>
                          <div className="text-xs text-slate-500">{d.email}</div>
                        </td>
                        <td className="py-3 pr-4 font-mono text-xs text-slate-700">
                          {d.doctorCode || '—'}
                        </td>
                        <td className="py-3 pr-4 text-slate-600">{d.specialization || '—'}</td>
                        <td className="py-3 pr-4 text-slate-600">{d.qualification || '—'}</td>
                        <td className="py-3">
                          <StatusBadge variant={d.isActive ? 'emerald' : 'rose'}>
                            {d.isActive ? 'Active' : 'Inactive'}
                          </StatusBadge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      ) : null}

      {!admin || user?.doctorProfile ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Assigned Patients
              </span>
              <p className="mt-2 text-3xl font-bold text-slate-900">
                {doc.assignedPatientsCount}
              </p>
              <Link
                to="/patients"
                className="mt-1 inline-block text-xs font-semibold text-teal-700 hover:text-teal-800"
              >
                Manage Patients →
              </Link>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Upcoming Appointments
              </span>
              <p className="mt-2 text-3xl font-bold text-slate-900">
                {doc.upcomingAppointmentsCount}
              </p>
              <Link
                to="/calendar"
                className="mt-1 inline-block text-xs font-semibold text-teal-700 hover:text-teal-800"
              >
                Open Calendar →
              </Link>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Completed Visits
              </span>
              <p className="mt-2 text-3xl font-bold text-slate-900">
                {doc.completedVisitsCount}
              </p>
              <Link
                to="/invoices"
                className="mt-1 inline-block text-xs font-semibold text-teal-700 hover:text-teal-800"
              >
                Manage Invoices →
              </Link>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <CalendarDays className="h-5 w-5 text-teal-600" />
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">
                    Upcoming Schedule
                  </h2>
                  <p className="text-xs text-slate-500">
                    Next scheduled and confirmed patient consultations.
                  </p>
                </div>
              </div>
              <Link
                to="/calendar"
                className="text-xs font-semibold text-teal-700 hover:text-teal-800"
              >
                View Full Calendar →
              </Link>
            </div>

            {doc.upcomingAppointments.length === 0 ? (
              <EmptyState
                title="No upcoming appointments scheduled"
                description="Your personal appointment queue is currently empty. Full scheduling controls arrive in Phase 2."
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {doc.upcomingAppointments.map((appt) => (
                  <div key={appt.id} className="flex items-center justify-between py-3 text-sm">
                    <div>
                      <p className="font-medium text-slate-900">{appt.patientName}</p>
                      <p className="text-xs text-slate-500">
                        {appt.appointmentDate} · {appt.startTime.slice(0, 5)}–{appt.endTime.slice(0, 5)}
                      </p>
                    </div>
                    <StatusBadge variant="sky">{appt.status}</StatusBadge>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
