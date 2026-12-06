import { api } from '../../shared/services/api';
import type {
  ApiResponse,
  AuditLogRecord,
  PaginationMeta,
  PatientDetailRecord,
  PatientRecord,
  PatientSortBy,
  PatientStatusFilter,
  SortOrder,
  UserRecord,
} from '../../shared/types/api';

export interface PatientPayload {
  fullName: string;
  phone?: string | null;
  email?: string | null;
  gender?: string | null;
  dateOfBirth?: string | null;
  addressLine?: string | null;
  city?: string | null;
  state?: string | null;
  postalCode?: string | null;
  country?: string | null;
  emergencyContactName?: string | null;
  emergencyContactPhone?: string | null;
  notes?: string | null;
  primaryDoctorId?: string;
}

export async function listPatientsApi(params: {
  page: number;
  limit: number;
  search?: string;
  gender?: string;
  status?: PatientStatusFilter;
  sortBy?: PatientSortBy;
  sortOrder?: SortOrder;
  doctorId?: string;
  createdFrom?: string;
  createdTo?: string;
}) {
  const { data } = await api.get<ApiResponse<PatientRecord[], PaginationMeta>>('/patients', {
    params,
  });
  return data;
}

export async function getPatientDetailApi(id: string) {
  const { data } = await api.get<ApiResponse<PatientDetailRecord>>(`/patients/${id}`);
  return data.data;
}

export async function createPatientApi(payload: PatientPayload) {
  const { data } = await api.post<ApiResponse<PatientRecord>>('/patients', payload);
  return data.data;
}

export async function updatePatientApi(id: string, payload: Omit<PatientPayload, 'primaryDoctorId'>) {
  const { data } = await api.patch<ApiResponse<PatientRecord>>(`/patients/${id}`, payload);
  return data.data;
}

export async function archivePatientApi(id: string) {
  const { data } = await api.post<ApiResponse<PatientRecord>>(`/patients/${id}/archive`);
  return data.data;
}

export async function restorePatientApi(id: string) {
  const { data } = await api.post<ApiResponse<PatientRecord>>(`/patients/${id}/restore`);
  return data.data;
}

export async function assignPatientDoctorApi(id: string, doctorId: string) {
  const { data } = await api.post<ApiResponse<PatientRecord>>(`/patients/${id}/assign-doctor`, {
    doctorId,
  });
  return data.data;
}

export async function listPatientAuditLogsApi(id: string, page = 1, limit = 15) {
  const { data } = await api.get<ApiResponse<AuditLogRecord[], PaginationMeta>>(
    `/patients/${id}/audit-logs`,
    { params: { page, limit } },
  );
  return data;
}

export async function listAssignableDoctorsApi(): Promise<UserRecord[]> {
  const { data } = await api.get<ApiResponse<UserRecord[], PaginationMeta>>('/users', {
    params: { roleSlug: 'DOCTOR', status: 'active', limit: 100 },
  });
  return data.data;
}
