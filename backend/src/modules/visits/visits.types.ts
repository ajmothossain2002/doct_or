export interface VisitRecord {
  id: string;
  visitCode: string;
  appointmentId: string;
  appointmentCode: string;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  patientPhone: string | null;
  doctorId: string;
  doctorName: string;
  doctorCode: string | null;
  visitedAt: string;
  status: 'COMPLETED';
  summary: string | null;
  invoiceId: string | null;
  invoiceNumber: string | null;
  invoiceStatus: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: string | null;
  updatedBy: string | null;
}

export interface VisitListFilter {
  page: number;
  limit: number;
  search?: string;
  patientId?: string;
  doctorId?: string;
  from?: string;
  to?: string;
  scopedDoctorId: string | null;
}
