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

export interface PatientDetail extends PatientRecord {
  visitHistory: PatientVisitSummary[];
}

export interface PatientListFilter {
  page: number;
  limit: number;
  search?: string;
  gender?: string;
  status: PatientStatusFilter;
  sortBy: PatientSortBy;
  sortOrder: SortOrder;
  doctorId?: string;
  createdFrom?: string;
  createdTo?: string;
  scopedDoctorId: string | null;
}
