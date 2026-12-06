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

export type PatientStatusFilter = 'active' | 'archived' | 'all';
export type PatientSortBy = 'created_at' | 'updated_at' | 'full_name' | 'patient_code';
export type SortOrder = 'asc' | 'desc';

export interface PatientRecord {
  id: string;
  patientCode: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  gender: string | null;
  dateOfBirth: string | null;
  address: string | null;
  addressLine: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  primaryDoctorId: string;
  primaryDoctorName: string;
  primaryDoctorCode: string | null;
  notes: string | null;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
  createdByName: string | null;
  updatedBy: string | null;
  updatedByName: string | null;
  deletedAt: string | null;
  deletedBy: string | null;
  deletedByName: string | null;
}

export interface PatientVisitSummary {
  id: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  status: string;
  reason: string | null;
  notes: string | null;
  doctorId: string;
  doctorName: string;
}

export interface PatientDetailRecord extends PatientRecord {
  visitHistory: PatientVisitSummary[];
}

export type AppointmentStatus =
  | 'SCHEDULED'
  | 'CONFIRMED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'NO_SHOW';

export interface AppointmentRecord {
  id: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  patientPhone: string | null;
  doctorId: string;
  doctorName: string;
  doctorCode: string | null;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
  reason: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export type PaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID' | 'REFUNDED' | 'CANCELLED';
export type PaymentMethod = 'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER' | 'OTHER';
export type PaymentEntryType = 'PAYMENT' | 'REFUND';

export interface InvoiceLineItemRecord {
  id: string;
  description: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
  sortOrder: number;
}

export interface InvoicePaymentRecord {
  id: string;
  entryType: PaymentEntryType;
  amount: string;
  paymentMethod: PaymentMethod;
  referenceNumber: string | null;
  paidAt: string;
  notes: string | null;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  appointmentId: string | null;
  doctorId: string;
  doctorName: string;
  doctorCode: string | null;
  patientId: string;
  patientCode: string;
  patientName: string;
  patientPhone: string | null;
  visitDate: string;
  subtotalAmount: string;
  discountAmount: string;
  taxAmount: string;
  totalAmount: string;
  paidAmount: string;
  refundedAmount: string;
  outstandingAmount: string;
  paymentStatus: PaymentStatus;
  notes: string | null;
  issuedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceDetailRecord extends InvoiceRecord {
  lineItems: InvoiceLineItemRecord[];
  payments: InvoicePaymentRecord[];
}

export interface IncomeReportRow {
  period: string;
  invoiceCount: number;
  invoicedAmount: string;
  paidAmount: string;
  refundedAmount: string;
  netCollectedAmount: string;
  outstandingAmount: string;
}

export interface IncomeReportTotals {
  invoiceCount: number;
  invoicedAmount: string;
  paidAmount: string;
  refundedAmount: string;
  netCollectedAmount: string;
  outstandingAmount: string;
}

export interface IncomeReportResponse {
  startDate?: string;
  endDate?: string;
  year?: number;
  doctorId: string | null;
  rows: IncomeReportRow[];
  totals: IncomeReportTotals;
}
