export interface UserRoleSummary {
  id: string;
  name: string;
  slug: string;
}

export interface DoctorProfileSummary {
  id: string;
  doctorCode: string;
  specialization: string | null;
  qualification: string | null;
  registrationNumber: string | null;
}

export interface UserSummary {
  id: string;
  email: string;
  phone: string | null;
  fullName: string;
  isActive: boolean;
  isVerified: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
  roles: UserRoleSummary[];
  doctorProfile: DoctorProfileSummary | null;
}

export interface UserListFilter {
  page: number;
  limit: number;
  search?: string;
  status?: 'all' | 'active' | 'inactive';
  roleSlug?: string;
}
