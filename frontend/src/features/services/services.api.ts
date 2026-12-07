import { api } from '../../shared/services/api';
import type {
  ApiResponse,
  PaginationMeta,
  ServiceRecord,
  ServiceSortBy,
  ServiceStatusFilter,
  SortOrder,
} from '../../shared/types/api';

export async function listServicesApi(params: {
  page?: number;
  limit?: number;
  search?: string;
  status?: ServiceStatusFilter;
  activeOnly?: boolean;
  doctorId?: string;
  sortBy?: ServiceSortBy;
  sortOrder?: SortOrder;
}) {
  const { data } = await api.get<ApiResponse<ServiceRecord[], PaginationMeta>>('/services', {
    params: {
      page: params.page ?? 1,
      limit: params.limit ?? 20,
      search: params.search || undefined,
      status: params.status || undefined,
      activeOnly: params.activeOnly ? 'true' : undefined,
      doctorId: params.doctorId || undefined,
      sortBy: params.sortBy || undefined,
      sortOrder: params.sortOrder || undefined,
    },
  });
  return data;
}

export async function createServiceApi(payload: {
  name: string;
  description?: string | null;
  pricePerDay: number;
  doctorId?: string | null;
  isActive?: boolean;
}) {
  const { data } = await api.post<ApiResponse<ServiceRecord>>('/services', payload);
  return data.data;
}

export async function updateServiceApi(
  id: string,
  payload: {
    name?: string;
    description?: string | null;
    pricePerDay?: number;
    isActive?: boolean;
  },
) {
  const { data } = await api.patch<ApiResponse<ServiceRecord>>(`/services/${id}`, payload);
  return data.data;
}

export async function deleteServiceApi(id: string) {
  const { data } = await api.delete<ApiResponse<ServiceRecord>>(`/services/${id}`);
  return data.data;
}

export async function restoreServiceApi(id: string) {
  const { data } = await api.post<ApiResponse<ServiceRecord>>(`/services/${id}/restore`);
  return data.data;
}
