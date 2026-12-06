export type AppointmentStatus =
  | 'SCHEDULED'
  | 'CONFIRMED'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'NO_SHOW';

export interface AppointmentRecord {
  id: string;
  patientId: string;
  patientCode: string;
  patientName: string;
  patientPhone: string | null;
  doctorId: string;
  doctorName: string;
  doctorCode: string | null;
  appointmentDate: string;
  startTime: string;
  endTime: string;
  status: AppointmentStatus;
  reason: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AppointmentListFilter {
  startDate?: string;
  endDate?: string;
  status?: AppointmentStatus;
  patientId?: string;
  doctorId?: string;
  scopedDoctorId: string | null;
}
