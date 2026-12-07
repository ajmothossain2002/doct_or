import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Search, XCircle } from 'lucide-react';
import toast from 'react-hot-toast';
import { Modal } from '../../shared/components/Modal';
import type {
  AppointmentRecord,
  PatientRecord,
  UserRecord,
} from '../../shared/types/api';
import { getApiErrorMessage } from '../../shared/utils/date';
import { hasAnyPermission, useAuthStore } from '../auth/auth.store';
import { listPatientsApi } from '../patients/patients.api';
import {
  checkAvailabilityApi,
  createAppointmentApi,
  rescheduleAppointmentApi,
  updateAppointmentApi,
} from './calendar.api';

interface AppointmentFormModalProps {
  open: boolean;
  mode: 'create' | 'edit' | 'reschedule';
  appointment: AppointmentRecord | null;
  defaultDate: string;
  defaultStartTime?: string;
  doctors: UserRecord[];
  onClose: () => void;
  onSaved: (appt: AppointmentRecord) => void;
}

const DURATION_PRESETS = [
  { label: '15 min', value: 15 },
  { label: '30 min', value: 30 },
  { label: '45 min', value: 45 },
  { label: '60 min', value: 60 },
];

function computeEndFromMinutes(startHm: string, mins: number): string {
  const [h, m] = startHm.split(':').map(Number);
  const total = Math.min(23 * 60 + 59, (h ?? 0) * 60 + (m ?? 0) + mins);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function AppointmentFormModal({
  open,
  mode,
  appointment,
  defaultDate,
  defaultStartTime = '10:00',
  doctors,
  onClose,
  onSaved,
}: AppointmentFormModalProps) {
  const { user } = useAuthStore();
  const canSelectDoctor = hasAnyPermission(user, [
    'appointments.view_all',
    'appointments.assign_doctor',
  ]);

  const [patientSearch, setPatientSearch] = useState('');
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [loadingPatients, setLoadingPatients] = useState(false);

  const [patientId, setPatientId] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [appointmentDate, setAppointmentDate] = useState(defaultDate);
  const [startTime, setStartTime] = useState(defaultStartTime);
  const [durationMode, setDurationMode] = useState<'preset' | 'custom'>('preset');
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [endTime, setEndTime] = useState(() => computeEndFromMinutes(defaultStartTime, 30));
  const [status, setStatus] = useState<'SCHEDULED' | 'CONFIRMED'>('SCHEDULED');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');

  const [availability, setAvailability] = useState<{
    available: boolean;
    message: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSubmitError(null);
    setAvailability(null);
    if (appointment && (mode === 'edit' || mode === 'reschedule')) {
      setPatientId(appointment.patientId);
      setDoctorId(appointment.doctorId);
      setAppointmentDate(appointment.appointmentDate);
      setStartTime(appointment.startTime.slice(0, 5));
      setEndTime(appointment.endTime.slice(0, 5));
      setDurationMode('custom');
      setStatus(appointment.status === 'CONFIRMED' ? 'CONFIRMED' : 'SCHEDULED');
      setReason(appointment.reason ?? '');
      setNotes(appointment.notes ?? '');
    } else {
      setPatientSearch('');
      setDoctorId(canSelectDoctor ? doctors[0]?.id ?? user?.id ?? '' : user?.id ?? '');
      setAppointmentDate(defaultDate);
      setStartTime(defaultStartTime);
      setDurationMode('preset');
      setDurationMinutes(30);
      setEndTime(computeEndFromMinutes(defaultStartTime, 30));
      setStatus('SCHEDULED');
      setReason('');
      setNotes('');
    }
  }, [open, mode, appointment, defaultDate, defaultStartTime, canSelectDoctor, doctors, user]);

  // Server-side patient search when creating an appointment
  useEffect(() => {
    if (!open || mode !== 'create') return;
    let active = true;
    const timer = window.setTimeout(async () => {
      setLoadingPatients(true);
      try {
        const res = await listPatientsApi({
          page: 1,
          limit: 50,
          status: 'active',
          search: patientSearch.trim() || undefined,
          doctorId: canSelectDoctor && doctorId ? doctorId : undefined,
        });
        if (!active) return;
        setPatients(res.data);
        if (res.data.length > 0 && !res.data.some((p) => p.id === patientId)) {
          setPatientId(res.data[0]!.id);
        } else if (res.data.length === 0) {
          setPatientId('');
        }
      } catch {
        if (active) setPatients([]);
      } finally {
        if (active) setLoadingPatients(false);
      }
    }, 200);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, mode, patientSearch, canSelectDoctor, doctorId, patientId]);

  useEffect(() => {
    if (durationMode === 'preset') {
      setEndTime(computeEndFromMinutes(startTime, durationMinutes));
    }
  }, [durationMode, startTime, durationMinutes]);

  const handleCheckAvailability = async () => {
    setSubmitError(null);
    try {
      const res = await checkAvailabilityApi({
        date: appointmentDate,
        startTime,
        ...(durationMode === 'preset' ? { durationMinutes } : { endTime }),
        doctorId: canSelectDoctor && doctorId ? doctorId : undefined,
        excludeAppointmentId: appointment?.id,
      });
      setAvailability(res);
    } catch (err) {
      setAvailability({
        available: false,
        message: getApiErrorMessage(err, 'Invalid slot parameters.'),
      });
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSubmitError(null);

    if (mode === 'create' && !patientId) {
      setSubmitError('Please select an active patient.');
      return;
    }

    if (endTime <= startTime) {
      setSubmitError('End time must be later than start time.');
      return;
    }

    setSaving(true);
    try {
      let saved: AppointmentRecord;
      if (mode === 'reschedule' && appointment) {
        saved = await rescheduleAppointmentApi(appointment.id, {
          appointmentDate,
          startTime,
          ...(durationMode === 'preset' ? { durationMinutes } : { endTime }),
          reason: reason.trim() || null,
        });
        toast.success(`Rescheduled ${saved.appointmentCode}.`);
      } else if (mode === 'edit' && appointment) {
        saved = await updateAppointmentApi(appointment.id, {
          status:
            appointment.status === 'SCHEDULED' && status === 'CONFIRMED' ? 'CONFIRMED' : undefined,
          reason: reason.trim() || null,
          notes: notes.trim() || null,
        });
        toast.success(`Updated ${saved.appointmentCode}.`);
      } else {
        saved = await createAppointmentApi({
          patientId,
          ...(canSelectDoctor && doctorId ? { doctorId } : {}),
          appointmentDate,
          startTime,
          ...(durationMode === 'preset' ? { durationMinutes } : { endTime }),
          status,
          reason: reason.trim() || null,
          notes: notes.trim() || null,
        });
        toast.success(`Scheduled ${saved.appointmentCode}.`);
      }

      onSaved(saved);
      onClose();
    } catch (err) {
      const msg = getApiErrorMessage(err, 'Failed to save appointment.');
      setSubmitError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const title =
    mode === 'reschedule'
      ? `Reschedule ${appointment?.appointmentCode ?? 'Appointment'}`
      : mode === 'edit'
        ? `Edit ${appointment?.appointmentCode ?? 'Appointment'}`
        : 'Schedule Appointment';

  return (
    <Modal
      open={open}
      onClose={saving ? () => undefined : onClose}
      title={title}
      subtitle={
        appointment
          ? `${appointment.patientName} (${appointment.patientCode}) · Dr. ${appointment.doctorName}`
          : 'Appointments use Asia/Kolkata practice time (10–240 minutes).'
      }
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {submitError ? (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700"
          >
            {submitError}
          </div>
        ) : null}

        {mode === 'create' ? (
          <>
            {canSelectDoctor ? (
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Doctor *
                </label>
                <select
                  value={doctorId}
                  onChange={(e) => setDoctorId(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
                >
                  {doctors.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.fullName}
                      {d.doctorProfile?.doctorCode ? ` (${d.doctorProfile.doctorCode})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-600">
                Patient (server search) *
              </label>
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={patientSearch}
                  onChange={(e) => setPatientSearch(e.target.value)}
                  placeholder="Type patient name, code, or phone..."
                  className="w-full rounded-xl border border-slate-200 py-1.5 pr-3 pl-8 text-xs focus:border-teal-500 focus:outline-none"
                />
              </div>
              <select
                required
                value={patientId}
                onChange={(e) => setPatientId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              >
                {loadingPatients ? (
                  <option value="">Searching patients...</option>
                ) : patients.length === 0 ? (
                  <option value="">No active patients found</option>
                ) : (
                  patients.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.fullName} ({p.patientCode}) {p.phone ? `· ${p.phone}` : ''}
                    </option>
                  ))
                )}
              </select>
            </div>
          </>
        ) : null}

        {mode === 'create' || mode === 'reschedule' ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Date *</label>
                <input
                  type="date"
                  required
                  value={appointmentDate}
                  onChange={(e) => {
                    setAppointmentDate(e.target.value);
                    setAvailability(null);
                  }}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Start Time (IST) *
                </label>
                <input
                  type="time"
                  required
                  value={startTime}
                  onChange={(e) => {
                    setStartTime(e.target.value);
                    setAvailability(null);
                  }}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
                />
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600">Duration / End Time</span>
                <div className="flex gap-1">
                  {DURATION_PRESETS.map((p) => (
                    <button
                      key={p.value}
                      type="button"
                      onClick={() => {
                        setDurationMode('preset');
                        setDurationMinutes(p.value);
                        setAvailability(null);
                      }}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                        durationMode === 'preset' && durationMinutes === p.value
                          ? 'bg-teal-600 text-white'
                          : 'bg-white text-slate-600 ring-1 ring-slate-200'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setDurationMode('custom')}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
                      durationMode === 'custom'
                        ? 'bg-teal-600 text-white'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200'
                    }`}
                  >
                    Custom
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <span>End Time:</span>
                  <input
                    type="time"
                    disabled={durationMode === 'preset'}
                    value={endTime}
                    onChange={(e) => {
                      setDurationMode('custom');
                      setEndTime(e.target.value);
                      setAvailability(null);
                    }}
                    className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs disabled:bg-slate-100"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleCheckAvailability}
                  className="text-xs font-semibold text-teal-700 hover:underline"
                >
                  Check Availability
                </button>
              </div>

              {availability ? (
                <div
                  className={`flex items-center gap-1.5 text-xs font-medium ${
                    availability.available ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {availability.available ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5" />
                  )}
                  <span>{availability.message}</span>
                </div>
              ) : null}
            </div>
          </>
        ) : null}

        {mode === 'create' || (mode === 'edit' && appointment?.status === 'SCHEDULED') ? (
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as 'SCHEDULED' | 'CONFIRMED')}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            >
              <option value="SCHEDULED">SCHEDULED</option>
              <option value="CONFIRMED">CONFIRMED</option>
            </select>
          </div>
        ) : null}

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">Visit Reason</label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Follow-up consultation"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
          />
        </div>

        {mode !== 'reschedule' ? (
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Notes</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>
        ) : null}

        <div className="flex justify-end gap-3 border-t border-slate-100 pt-3">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || (mode === 'create' && !patientId)}
            className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
          >
            {saving
              ? 'Saving...'
              : mode === 'reschedule'
                ? 'Confirm Reschedule'
                : mode === 'edit'
                  ? 'Save Changes'
                  : 'Schedule Visit'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
