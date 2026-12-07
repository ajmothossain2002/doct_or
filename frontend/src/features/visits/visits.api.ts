import { api } from '../../shared/services/api';
import type { ApiResponse, PaginationMeta, VisitRecord } from '../../shared/types/api';

export async function listVisitsApi(params: {
  page?: number;
  limit?: number;
  search?: string;
  patientId?: string;
  doctorId?: string;
  from?: string;
  to?: string;
}) {
  const { data } = await api.get<ApiResponse<VisitRecord[], PaginationMeta>>('/visits', {
    params: {
      page: params.page ?? 1,
      limit: params.limit ?? 20,
      search: params.search || undefined,
      patientId: params.patientId || undefined,
      doctorId: params.doctorId || undefined,
      from: params.from || undefined,
      to: params.to || undefined,
    },
  });
  return data;
}

export async function getVisitDetailApi(id: string) {
  const { data } = await api.get<ApiResponse<VisitRecord>>(`/visits/${id}`);
  return data.data;
}

export async function updateVisitSummaryApi(id: string, summary: string | null) {
  const { data } = await api.patch<ApiResponse<VisitRecord>>(`/visits/${id}`, { summary });
  return data.data;
}
