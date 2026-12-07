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

export type AppointmentSortBy = 'appointment_date' | 'created_at' | 'status' | 'appointment_code';

export interface AppointmentRecord {
  id: string;
  appointmentCode: string;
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
  cancellationReason: string | null;
  cancelledAt: string | null;
  cancelledBy: string | null;
  cancelledByName: string | null;
  visitId: string | null;
  visitCode: string | null;
  invoiceId: string | null;
  invoiceNumber: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
  createdByName: string | null;
  updatedBy: string | null;
  updatedByName: string | null;
}

export interface CalendarEventSummary {
  id: string;
  appointmentCode: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  doctorId: string;
  doctorName: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
  reason: string | null;
}

export interface VisitRecord {
  id: string;
  visitCode: string;
  appointmentId: string;
  appointmentCode: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  patientPhone: string | null;
  doctorId: string;
  doctorName: string;
  doctorCode: string | null;
  visitedAt: string;
  status: 'COMPLETED';
  summary: string | null;
  invoiceId: string | null;
  invoiceNumber: string | null;
  invoiceStatus: string | null;
  createdAt: string;
  updatedAt: string;
}

export type InvoiceLifecycleStatus = 'DRAFT' | 'ISSUED' | 'PARTIALLY_PAID' | 'PAID' | 'VOID';
export type DiscountType = 'FIXED' | 'PERCENT';
export type PaymentStatus = 'UNPAID' | 'PARTIAL' | 'PAID' | 'REFUNDED' | 'CANCELLED';
export type PaymentMethod = 'CASH' | 'UPI' | 'CARD' | 'BANK_TRANSFER' | 'OTHER';
export type PaymentEntryType = 'PAYMENT' | 'REFUND';

export interface InvoiceLineItemRecord {
  id: string;
  serviceId: string | null;
  serviceCode: string | null;
  description: string;
  quantity: number;
  unitPrice: string;
  lineSubtotal: string;
  discountAmount: string;
  taxRate: string | null;
  taxAmount: string;
  lineTotal: string;
  sortOrder: number;
}

export interface InvoicePaymentRecord {
  id: string;
  paymentNumber: string;
  entryType: PaymentEntryType;
  amount: string;
  paymentMethod: PaymentMethod;
  referenceNumber: string | null;
  paidAt: string;
  notes: string | null;
  receivedBy: string | null;
  receivedByName: string | null;
}

export interface InvoiceRecord {
  id: string;
  invoiceNumber: string;
  visitId: string | null;
  visitCode: string | null;
  appointmentId: string | null;
  appointmentCode: string | null;
  doctorId: string;
  doctorName: string;
  doctorCode: string | null;
  doctorQualification: string | null;
  patientId: string;
  patientCode: string;
  patientName: string;
  patientPhone: string | null;
  visitDate: string;
  invoiceDate: string;
  dueDate: string | null;
  currencyCode: string;
  subtotalAmount: string;
  discountType: DiscountType | null;
  discountValue: string;
  discountAmount: string;
  taxRate: string | null;
  taxAmount: string;
  totalAmount: string;
  paidAmount: string;
  refundedAmount: string;
  balanceAmount: string;
  outstandingAmount: string;
  status: InvoiceLifecycleStatus;
  paymentStatus: PaymentStatus;
  notes: string | null;
  voidedAt: string | null;
  voidedBy: string | null;
  voidReason: string | null;
  issuedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceDetailRecord extends InvoiceRecord {
  lineItems: InvoiceLineItemRecord[];
  payments: InvoicePaymentRecord[];
}

export type ServiceStatusFilter = 'active' | 'deleted' | 'all';
export type ServiceSortBy = 'updated_at' | 'created_at' | 'name' | 'price_per_day' | 'service_code';

export interface ServiceRecord {
  id: string;
  serviceCode: string;
  name: string;
  description: string | null;
  pricePerDay: string;
  doctorId: string | null;
  doctorName: string | null;
  isActive: boolean;
  isDeleted: boolean;
  deletedAt: string | null;
  deletedBy: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
  updatedBy: string | null;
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
