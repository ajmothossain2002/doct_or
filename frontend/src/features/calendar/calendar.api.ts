import { api } from '../../shared/services/api';
import type {
  ApiResponse,
  AppointmentRecord,
  AppointmentStatus,
} from '../../shared/types/api';

export async function listAppointmentsApi(params: {
  startDate?: string;
  endDate?: string;
  status?: AppointmentStatus | '';
  doctorId?: string;
}) {
  const { data } = await api.get<ApiResponse<AppointmentRecord[]>>('/appointments', {
    params: {
      startDate: params.startDate || undefined,
      endDate: params.endDate || undefined,
      status: params.status || undefined,
      doctorId: params.doctorId || undefined,
    },
  });
  return data.data;
}

export async function createAppointmentApi(payload: {
  patientId: string;
  doctorId?: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  status?: 'SCHEDULED' | 'CONFIRMED';
  reason?: string | null;
  notes?: string | null;
}) {
  const { data } = await api.post<ApiResponse<AppointmentRecord>>('/appointments', payload);
  return data.data;
}

export async function updateAppointmentApi(
  id: string,
  payload: {
    appointmentDate?: string;
    startTime?: string;
    endTime?: string;
    status?: AppointmentStatus;
    reason?: string | null;
    notes?: string | null;
  },
) {
  const { data } = await api.patch<ApiResponse<AppointmentRecord>>(`/appointments/${id}`, payload);
  return data.data;
}

export async function cancelAppointmentApi(id: string) {
  const { data } = await api.delete<ApiResponse<AppointmentRecord>>(`/appointments/${id}`);
  return data.data;
}
