import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuditLogsPage } from '../../features/audit-logs/AuditLogsPage';
import { LoginPage } from '../../features/auth/LoginPage';
import { ProfilePage } from '../../features/auth/ProfilePage';
import { DashboardPage } from '../../features/dashboard/DashboardPage';
import { PermissionsPage } from '../../features/permissions/PermissionsPage';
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

              <Route path="*" element={<Navigate to="/dashboard" replace />} />
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
