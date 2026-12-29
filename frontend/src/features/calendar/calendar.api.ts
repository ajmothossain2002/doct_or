import { api } from '../../shared/services/api';
import type {
  ApiResponse,
  AppointmentRecord,
  AppointmentSortBy,
  AppointmentStatus,
  AuditLogRecord,
  CalendarEventSummary,
  PaginationMeta,
  SortOrder,
} from '../../shared/types/api';

export async function listAppointmentsApi(params: {
  page?: number;
  limit?: number;
  from?: string;
  to?: string;
  status?: AppointmentStatus | '';
  patientId?: string;
  doctorId?: string;
  search?: string;
  sortBy?: AppointmentSortBy;
  sortOrder?: SortOrder;
}) {
  const { data } = await api.get<ApiResponse<AppointmentRecord[], PaginationMeta>>('/appointments', {
    params: {
      page: params.page ?? 1,
      limit: params.limit ?? 20,
      from: params.from || undefined,
      to: params.to || undefined,
      status: params.status || undefined,
      patientId: params.patientId || undefined,
      doctorId: params.doctorId || undefined,
      search: params.search || undefined,
      sortBy: params.sortBy || undefined,
      sortOrder: params.sortOrder || undefined,
    },
  });
  return data;
}

export async function listCalendarEventsApi(params: {
  from: string;
  to: string;
  view?: 'month' | 'week' | 'day';
  status?: AppointmentStatus | '';
  doctorId?: string;
  patientId?: string;
  search?: string;
}) {
  const { data } = await api.get<ApiResponse<CalendarEventSummary[]>>('/calendar/events', {
    params: {
      from: params.from,
      to: params.to,
      view: params.view,
      status: params.status || undefined,
      doctorId: params.doctorId || undefined,
      patientId: params.patientId || undefined,
      search: params.search || undefined,
    },
  });
  return data.data;
}

export async function checkAvailabilityApi(params: {
  date: string;
  startTime: string;
  endTime?: string;
  durationMinutes?: number;
  doctorId?: string;
  excludeAppointmentId?: string;
}) {
  const { data } = await api.get<
    ApiResponse<{ available: boolean; endTime: string; message: string }>
  >('/appointments/availability', { params });
  return data.data;
}

export async function checkBatchAvailabilityApi(payload: {
  dates: string[];
  startTime: string;
  endTime?: string;
  durationMinutes?: number;
  doctorId?: string;
}) {
  const { data } = await api.post<
    ApiResponse<{
      endTime: string;
      allAvailable: boolean;
      results: Array<{ date: string; available: boolean; message: string }>;
    }>
  >('/appointments/availability/batch', payload);
  return data.data;
}

export async function getAppointmentDetailApi(id: string) {
  const { data } = await api.get<ApiResponse<AppointmentRecord>>(`/appointments/${id}`);
  return data.data;
}

export async function createAppointmentApi(payload: {
  patientId: string;
  doctorId?: string;
  appointmentDate: string;
  startTime: string;
  endTime?: string;
  durationMinutes?: number;
  status?: 'SCHEDULED' | 'CONFIRMED';
  reason?: string | null;
  notes?: string | null;
}) {
  const { data } = await api.post<ApiResponse<AppointmentRecord>>('/appointments', payload);
  return data.data;
}

export async function createBatchAppointmentsApi(payload: {
  patientId: string;
  doctorId?: string;
  dates?: string[];
  dateRange?: { from: string; to: string; daysOfWeek?: number[] };
  startTime: string;
  endTime?: string;
  durationMinutes?: number;
  status?: 'SCHEDULED' | 'CONFIRMED';
  reason?: string | null;
  notes?: string | null;
  skipConflicts?: boolean;
}) {
  const { data } = await api.post<
    ApiResponse<{ created: AppointmentRecord[]; skippedDates: string[] }>
  >('/appointments/batch', payload);
  return data.data;
}

export async function updateAppointmentApi(
  id: string,
  payload: {
    status?: AppointmentStatus;
    reason?: string | null;
    notes?: string | null;
  },
) {
  const { data } = await api.patch<ApiResponse<AppointmentRecord>>(`/appointments/${id}`, payload);
  return data.data;
}

export async function rescheduleAppointmentApi(
  id: string,
  payload: {
    appointmentDate: string;
    startTime: string;
    endTime?: string;
    durationMinutes?: number;
    reason?: string | null;
  },
) {
  const { data } = await api.post<ApiResponse<AppointmentRecord>>(
    `/appointments/${id}/reschedule`,
    payload,
  );
  return data.data;
}

export async function cancelAppointmentApi(id: string, cancellationReason?: string | null) {
  const { data } = await api.post<ApiResponse<AppointmentRecord>>(`/appointments/${id}/cancel`, {
    cancellationReason: cancellationReason || null,
  });
  return data.data;
}

export async function completeAppointmentApi(id: string, summary?: string | null) {
  const { data } = await api.post<ApiResponse<AppointmentRecord>>(
    `/appointments/${id}/complete`,
    summary ? { summary } : {},
  );
  return data.data;
}

export async function markNoShowAppointmentApi(id: string) {
  const { data } = await api.post<ApiResponse<AppointmentRecord>>(`/appointments/${id}/no-show`);
  return data.data;
}

export async function assignAppointmentDoctorApi(id: string, doctorId: string) {
  const { data } = await api.post<ApiResponse<AppointmentRecord>>(
    `/appointments/${id}/assign-doctor`,
    { doctorId },
  );
  return data.data;
}

export async function getAppointmentHistoryApi(id: string, page = 1, limit = 20) {
  const { data } = await api.get<ApiResponse<AuditLogRecord[], PaginationMeta>>(
    `/appointments/${id}/history`,
    { params: { page, limit } },
  );
  return data;
}
