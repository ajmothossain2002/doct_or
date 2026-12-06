import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuditLogsPage } from '../../features/audit-logs/AuditLogsPage';
import { LoginPage } from '../../features/auth/LoginPage';
import { ProfilePage } from '../../features/auth/ProfilePage';
import { CalendarPage } from '../../features/calendar/CalendarPage';
import { DashboardPage } from '../../features/dashboard/DashboardPage';
import { InvoicesPage } from '../../features/invoices/InvoicesPage';
import { PatientDetailPage } from '../../features/patients/PatientDetailPage';
import { PatientsPage } from '../../features/patients/PatientsPage';
import { PermissionsPage } from '../../features/permissions/PermissionsPage';
import { ReportsPage } from '../../features/reports/ReportsPage';
import { RolesPage } from '../../features/roles/RolesPage';
import { UsersPage } from '../../features/users/UsersPage';
import { AppLayout } from '../layouts/AppLayout';
import { AuthProvider } from '../providers/AuthProvider';
import { ProtectedRoute } from './ProtectedRoute';

export function AppRouter() {
  return (
    <AuthProvider>
      <Toaster position="top-right" />
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />

          <Route element={<ProtectedRoute />}>
            <Route element={<AppLayout />}>
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/profile" element={<ProfilePage />} />

              <Route element={<ProtectedRoute requiredPermission="dashboard.view" />}>
                <Route path="/dashboard" element={<DashboardPage />} />
              </Route>

              <Route element={<ProtectedRoute requiredPermission="users.view" />}>
                <Route path="/users" element={<UsersPage />} />
              </Route>

              <Route element={<ProtectedRoute requiredPermission="roles.view" />}>
                <Route path="/roles" element={<RolesPage />} />
              </Route>

              <Route
                element={
                  <ProtectedRoute
                    requiredAnyPermission={['roles.assign_permissions', 'roles.view']}
                  />
                }
              >
                <Route path="/permissions" element={<PermissionsPage />} />
              </Route>

              <Route element={<ProtectedRoute requiredPermission="audit.view" />}>
                <Route path="/audit-logs" element={<AuditLogsPage />} />
              </Route>

              <Route element={<ProtectedRoute requiredPermission="patients.view" />}>
                <Route path="/patients" element={<PatientsPage />} />
                <Route path="/patients/:id" element={<PatientDetailPage />} />
              </Route>

              <Route element={<ProtectedRoute requiredPermission="calendar.view" />}>
                <Route path="/calendar" element={<CalendarPage />} />
              </Route>

              <Route element={<ProtectedRoute requiredPermission="invoices.view" />}>
                <Route path="/invoices" element={<InvoicesPage />} />
              </Route>

              <Route element={<ProtectedRoute requiredPermission="reports.view" />}>
                <Route path="/reports" element={<ReportsPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
