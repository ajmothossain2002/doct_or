export interface AuthUserSummary {
  id: string;
  email: string;
  phone: string | null;
  fullName: string;
  isActive: boolean;
  isVerified: boolean;
  lastLoginAt: string | null;
  roles: Array<{ id: string; name: string; slug: string }>;
  permissions: string[];
  doctorProfile: {
    id: string;
    doctorCode: string;
    specialization: string | null;
    qualification: string | null;
    registrationNumber: string | null;
  } | null;
}

export interface RequestMeta {
  ipAddress: string | null;
  userAgent: string | null;
}
