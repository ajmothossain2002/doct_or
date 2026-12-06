export interface ApiResponse<T, M = null> {
  success: boolean;
  message: string;
  data: T;
  meta: M;
}

export interface ApiErrorPayload {
  success: false;
  message: string;
  error: {
    code: string;
    details?: Array<{ path: string; message: string }>;
  };
  meta: null;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface RoleSummary {
  id: string;
  name: string;
  slug: string;
}

export interface DoctorProfile {
  id: string;
  doctorCode: string;
  specialization: string | null;
  qualification: string | null;
  registrationNumber: string | null;
}

export interface AuthUser {
  id: string;
  email: string;
  phone: string | null;
  fullName: string;
  isActive: boolean;
  isVerified: boolean;
  lastLoginAt: string | null;
  roles: RoleSummary[];
  permissions: string[];
  doctorProfile: DoctorProfile | null;
}

export interface UserRecord {
  id: string;
  email: string;
  phone: string | null;
  fullName: string;
  isActive: boolean;
  isVerified: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  roles: RoleSummary[];
  doctorProfile: DoctorProfile | null;
}

export interface PermissionRecord {
  id: string;
  module: string;
  action: string;
  permissionKey: string;
  description: string | null;
}

export interface PermissionModuleGroup {
  module: string;
  permissions: PermissionRecord[];
}

export interface RoleRecord {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isSystemRole: boolean;
  permissionCount: number;
  userCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface RoleDetail extends RoleRecord {
  permissions: PermissionRecord[];
}

export interface AuditLogRecord {
  id: string;
  user_id: string | null;
  actor_name: string | null;
  actor_email: string | null;
  action: string;
  module: string;
  entity_type: string;
  entity_id: string | null;
  old_values: unknown;
  new_values: unknown;
  ip_address: string | null;
  user_agent: string | null;
  created_at: string;
}

export interface DashboardSummary {
  adminSummary: {
    totalUsers: number;
    activeUsers: number;
    inactiveUsers: number;
    totalDoctors: number;
    totalRoles: number;
    recentAuditEvents24h: number;
    doctors: Array<{
      userId: string;
      fullName: string;
      email: string;
      isActive: boolean;
      doctorCode: string | null;
      specialization: string | null;
      qualification: string | null;
    }>;
  } | null;
  doctorSummary: {
    assignedPatientsCount: number;
    upcomingAppointmentsCount: number;
    completedVisitsCount: number;
    upcomingAppointments: Array<{
      id: string;
      patientId: string;
      patientName: string;
      doctorId: string;
      appointmentDate: string;
      startTime: string;
      endTime: string;
      status: string;
      reason: string | null;
    }>;
  };
}
