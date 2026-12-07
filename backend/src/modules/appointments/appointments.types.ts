export type AppointmentStatus =
  | 'SCHEDULED'
  | 'CONFIRMED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'NO_SHOW';

export type AppointmentSortBy = 'appointment_date' | 'created_at' | 'status' | 'appointment_code';
export type SortOrder = 'asc' | 'desc';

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

export interface AppointmentListFilter {
  page: number;
  limit: number;
  from?: string;
  to?: string;
  status?: AppointmentStatus;
  patientId?: string;
  doctorId?: string;
  search?: string;
  sortBy: AppointmentSortBy;
  sortOrder: SortOrder;
  scopedDoctorId: string | null;
}

export interface CalendarEventsFilter {
  from: string;
  to: string;
  status?: AppointmentStatus;
  patientId?: string;
  doctorId?: string;
  search?: string;
  scopedDoctorId: string | null;
}
