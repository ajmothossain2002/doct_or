import { Navigate, Outlet } from 'react-router-dom';
import { hasAnyPermission, hasPermission, useAuthStore } from '../../features/auth/auth.store';

interface ProtectedRouteProps {
  requiredPermission?: string;
  requiredAnyPermission?: string[];
}

export function ProtectedRoute({ requiredPermission, requiredAnyPermission }: ProtectedRouteProps) {
  const { accessToken, user } = useAuthStore();

  if (!accessToken || !user) {
    return <Navigate to="/login" replace />;
  }

  if (requiredPermission && !hasPermission(user, requiredPermission)) {
    return <Navigate to="/dashboard" replace />;
  }

  if (requiredAnyPermission && !hasAnyPermission(user, requiredAnyPermission)) {
    return <Navigate to="/dashboard" replace />;
  }

  return <Outlet />;
}
