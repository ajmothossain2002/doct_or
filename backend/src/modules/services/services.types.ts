export type ServiceStatusFilter = 'active' | 'deleted' | 'all';
export type ServiceSortBy = 'updated_at' | 'created_at' | 'name' | 'price_per_day' | 'service_code';
export type SortOrder = 'asc' | 'desc';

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

export interface ServiceListFilter {
  page: number;
  limit: number;
  search?: string;
  status: ServiceStatusFilter;
  activeOnly?: boolean;
  doctorId?: string;
  sortBy: ServiceSortBy;
  sortOrder: SortOrder;
  scopedDoctorId: string | null;
}
