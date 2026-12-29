import { useEffect, useMemo, useState, type FormEvent } from 'react';
import axios from 'axios';
import {
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Search,
  UserPlus,
  X,
  XCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { Modal } from '../../shared/components/Modal';
import type {
  ApiErrorPayload,
  AppointmentRecord,
  PatientRecord,
  UserRecord,
} from '../../shared/types/api';
import { getApiErrorMessage } from '../../shared/utils/date';
import { hasAnyPermission, hasPermission, useAuthStore } from '../auth/auth.store';
import { createPatientApi, listPatientsApi } from '../patients/patients.api';
import {
  checkAvailabilityApi,
  checkBatchAvailabilityApi,
  createAppointmentApi,
  createBatchAppointmentsApi,
  rescheduleAppointmentApi,
  updateAppointmentApi,
} from './calendar.api';

interface AppointmentFormModalProps {
  open: boolean;
  mode: 'create' | 'edit' | 'reschedule';
  appointment: AppointmentRecord | null;
  defaultDate: string;
  defaultStartTime?: string;
  initialSelectedDates?: string[];
  doctors: UserRecord[];
  onClose: () => void;
  onSaved: (appt: AppointmentRecord) => void;
}

type DateSelectionMode = 'single' | 'multiple' | 'range';

const DURATION_PRESETS = [
  { label: '15 min', value: 15 },
  { label: '30 min', value: 30 },
  { label: '45 min', value: 45 },
  { label: '60 min', value: 60 },
];

const WEEKDAYS = [
  { label: 'Sun', value: 0 },
  { label: 'Mon', value: 1 },
  { label: 'Tue', value: 2 },
  { label: 'Wed', value: 3 },
  { label: 'Thu', value: 4 },
  { label: 'Fri', value: 5 },
  { label: 'Sat', value: 6 },
];

function computeEndFromMinutes(startHm: string, mins: number): string {
  const [h, m] = startHm.split(':').map(Number);
  const total = Math.min(23 * 60 + 59, (h ?? 0) * 60 + (m ?? 0) + mins);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function toYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function buildMiniMonthCells(monthAnchorYmd: string) {
  const [y, m] = monthAnchorYmd.split('-').map(Number);
  const first = new Date(y!, m! - 1, 1);
  const last = new Date(y!, m!, 0);
  const startDt = new Date(y!, m! - 1, 1 - first.getDay());
  const totalCells = Math.ceil((first.getDay() + last.getDate()) / 7) * 7;
  const cells: string[] = [];
  for (let i = 0; i < totalCells; i++) {
    cells.push(toYmd(new Date(startDt.getFullYear(), startDt.getMonth(), startDt.getDate() + i)));
  }
  return {
    monthIndex: m! - 1,
    monthLabel: first.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }),
    cells,
  };
}

function expandRangeDates(from: string, to: string, daysOfWeek: number[]): string[] {
  if (!from || !to || to < from) return [];
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  const startUtc = Date.UTC(fy!, fm! - 1, fd!);
  const endUtc = Date.UTC(ty!, tm! - 1, td!);
  const allowed = daysOfWeek.length > 0 ? new Set(daysOfWeek) : null;
  const out: string[] = [];
  for (let cur = startUtc; cur <= endUtc && out.length <= 60; cur += 86_400_000) {
    const dt = new Date(cur);
    if (allowed && !allowed.has(dt.getUTCDay())) continue;
    out.push(dt.toISOString().slice(0, 10));
  }
  return out;
}

export function AppointmentFormModal({
  open,
  mode,
  appointment,
  defaultDate,
  defaultStartTime = '10:00',
  initialSelectedDates,
  doctors,
  onClose,
  onSaved,
}: AppointmentFormModalProps) {
  const { user } = useAuthStore();
  const canSelectDoctor = hasAnyPermission(user, [
    'appointments.view_all',
    'appointments.assign_doctor',
  ]);
  const canCreatePatient = hasPermission(user, 'patients.create');
  const canAssignPatientDoctor = hasPermission(user, 'patients.assign');

  const [patientSearch, setPatientSearch] = useState('');
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [loadingPatients, setLoadingPatients] = useState(false);

  const [patientId, setPatientId] = useState('');
  const [doctorId, setDoctorId] = useState('');

  // Date selection states
  const [dateMode, setDateMode] = useState<DateSelectionMode>('single');
  const [appointmentDate, setAppointmentDate] = useState(defaultDate);
  const [selectedDates, setSelectedDates] = useState<string[]>([defaultDate]);
  const [pickerMonth, setPickerMonth] = useState(defaultDate);
  const [rangeFrom, setRangeFrom] = useState(defaultDate);
  const [rangeTo, setRangeTo] = useState(defaultDate);
  const [rangeDaysOfWeek, setRangeDaysOfWeek] = useState<number[]>([0, 1, 2, 3, 4, 5, 6]);
  const [excludedRangeDates, setExcludedRangeDates] = useState<string[]>([]);
  const [skipConflicts, setSkipConflicts] = useState(false);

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
    perDate?: Record<string, boolean>;
  } | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [conflictDates, setConflictDates] = useState<string[]>([]);

  // Quick Add Patient sub-modal states
  const [quickPatientOpen, setQuickPatientOpen] = useState(false);
  const [qpFullName, setQpFullName] = useState('');
  const [qpPhone, setQpPhone] = useState('');
  const [qpDoctorId, setQpDoctorId] = useState('');
  const [qpSaving, setQpSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setSubmitError(null);
    setAvailability(null);
    setConflictDates([]);
    setQuickPatientOpen(false);
    setQpFullName('');
    setQpPhone('');

    if (appointment && (mode === 'edit' || mode === 'reschedule')) {
      setPatientId(appointment.patientId);
      setDoctorId(appointment.doctorId);
      setDateMode('single');
      setAppointmentDate(appointment.appointmentDate);
      setSelectedDates([appointment.appointmentDate]);
      setStartTime(appointment.startTime.slice(0, 5));
      setEndTime(appointment.endTime.slice(0, 5));
      setDurationMode('custom');
      setStatus(appointment.status === 'CONFIRMED' ? 'CONFIRMED' : 'SCHEDULED');
      setReason(appointment.reason ?? '');
      setNotes(appointment.notes ?? '');
    } else {
      const initialMulti =
        initialSelectedDates && initialSelectedDates.length > 1
          ? Array.from(new Set(initialSelectedDates)).sort()
          : null;
      const defaultDoc = canSelectDoctor ? doctors[0]?.id ?? user?.id ?? '' : user?.id ?? '';

      setPatientSearch('');
      setDoctorId(defaultDoc);
      setQpDoctorId(defaultDoc);
      setDateMode(initialMulti ? 'multiple' : 'single');
      setAppointmentDate(initialMulti ? initialMulti[0]! : defaultDate);
      setSelectedDates(initialMulti ?? [defaultDate]);
      setPickerMonth(initialMulti ? initialMulti[0]! : defaultDate);
      setRangeFrom(defaultDate);
      setRangeTo(defaultDate);
      setRangeDaysOfWeek([0, 1, 2, 3, 4, 5, 6]);
      setExcludedRangeDates([]);
      setSkipConflicts(false);
      setStartTime(defaultStartTime);
      setDurationMode('preset');
      setDurationMinutes(30);
      setEndTime(computeEndFromMinutes(defaultStartTime, 30));
      setStatus('SCHEDULED');
      setReason('');
      setNotes('');
    }
  }, [
    open,
    mode,
    appointment,
    defaultDate,
    defaultStartTime,
    initialSelectedDates,
    canSelectDoctor,
    doctors,
    user,
  ]);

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
        setPatients((prev) => {
          // Keep freshly quick-added patient if it was just created
          const selectedExisting = prev.find((p) => p.id === patientId);
          if (selectedExisting && !res.data.some((p) => p.id === selectedExisting.id)) {
            return [selectedExisting, ...res.data];
          }
          return res.data;
        });
        if (res.data.length > 0 && !patientId) {
          setPatientId(res.data[0]!.id);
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

  const miniMonth = useMemo(() => buildMiniMonthCells(pickerMonth), [pickerMonth]);

  const effectiveDates = useMemo(() => {
    if (mode !== 'create' || dateMode === 'single') {
      return appointmentDate ? [appointmentDate] : [];
    }
    if (dateMode === 'multiple') {
      return Array.from(new Set(selectedDates)).sort();
    }
    const rawRange = expandRangeDates(rangeFrom, rangeTo, rangeDaysOfWeek);
    const excludedSet = new Set(excludedRangeDates);
    return rawRange.filter((d) => !excludedSet.has(d));
  }, [
    mode,
    dateMode,
    appointmentDate,
    selectedDates,
    rangeFrom,
    rangeTo,
    rangeDaysOfWeek,
    excludedRangeDates,
  ]);

  const toggleMultiDate = (ymd: string) => {
    setAvailability(null);
    setConflictDates([]);
    setSelectedDates((prev) => {
      if (prev.includes(ymd)) {
        return prev.filter((d) => d !== ymd);
      }
      if (prev.length >= 60) {
        toast.error('Maximum 60 dates can be selected at once.');
        return prev;
      }
      return [...prev, ymd].sort();
    });
  };

  const toggleWeekday = (dayVal: number) => {
    setAvailability(null);
    setConflictDates([]);
    setExcludedRangeDates([]);
    setRangeDaysOfWeek((prev) => {
      if (prev.includes(dayVal)) {
        return prev.length > 1 ? prev.filter((d) => d !== dayVal) : prev;
      }
      return [...prev, dayVal].sort((a, b) => a - b);
    });
  };

  const handleCheckAvailability = async () => {
    setSubmitError(null);
    setConflictDates([]);
    if (effectiveDates.length === 0) {
      setAvailability({ available: false, message: 'Select at least one date.' });
      return;
    }

    try {
      if (effectiveDates.length === 1 && mode !== 'create') {
        const res = await checkAvailabilityApi({
          date: effectiveDates[0]!,
          startTime,
          ...(durationMode === 'preset' ? { durationMinutes } : { endTime }),
          doctorId: canSelectDoctor && doctorId ? doctorId : undefined,
          excludeAppointmentId: appointment?.id,
        });
        setAvailability(res);
      } else if (effectiveDates.length === 1) {
        const res = await checkAvailabilityApi({
          date: effectiveDates[0]!,
          startTime,
          ...(durationMode === 'preset' ? { durationMinutes } : { endTime }),
          doctorId: canSelectDoctor && doctorId ? doctorId : undefined,
        });
        setAvailability(res);
      } else {
        const res = await checkBatchAvailabilityApi({
          dates: effectiveDates,
          startTime,
          ...(durationMode === 'preset' ? { durationMinutes } : { endTime }),
          doctorId: canSelectDoctor && doctorId ? doctorId : undefined,
        });
        const perDate: Record<string, boolean> = {};
        const badDates: string[] = [];
        for (const r of res.results) {
          perDate[r.date] = r.available;
          if (!r.available) badDates.push(r.date);
        }
        setConflictDates(badDates);
        setAvailability({
          available: res.allAvailable,
          perDate,
          message: res.allAvailable
            ? `All ${effectiveDates.length} dates are available.`
            : `${badDates.length} of ${effectiveDates.length} date(s) have conflicts: ${badDates.join(', ')}.`,
        });
      }
    } catch (err) {
      setAvailability({
        available: false,
        message: getApiErrorMessage(err, 'Invalid slot parameters.'),
      });
    }
  };

  const handleQuickPatientSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (qpSaving) return;
    if (qpFullName.trim().length < 2) {
      toast.error('Patient full name must be at least 2 characters.');
      return;
    }

    setQpSaving(true);
    try {
      const targetDoc = canAssignPatientDoctor ? qpDoctorId || doctorId || undefined : undefined;
      const created = await createPatientApi({
        fullName: qpFullName.trim(),
        phone: qpPhone.trim() || null,
        primaryDoctorId: targetDoc,
      });
      setPatients((prev) => [created, ...prev.filter((p) => p.id !== created.id)]);
      setPatientId(created.id);
      setQuickPatientOpen(false);
      setQpFullName('');
      setQpPhone('');
      toast.success(`Patient "${created.fullName}" (${created.patientCode}) added and selected.`);
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to create patient.'));
    } finally {
      setQpSaving(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSubmitError(null);
    setConflictDates([]);

    if (mode === 'create' && !patientId) {
      setSubmitError('Please select or add an active patient.');
      return;
    }

    if ((mode === 'create' || mode === 'reschedule') && effectiveDates.length === 0) {
      setSubmitError('Select at least one appointment date.');
      return;
    }

    if (endTime <= startTime) {
      setSubmitError('End time must be later than start time.');
      return;
    }

    setSaving(true);
    try {
      let savedForCallback: AppointmentRecord;
      if (mode === 'reschedule' && appointment) {
        savedForCallback = await rescheduleAppointmentApi(appointment.id, {
          appointmentDate,
          startTime,
          ...(durationMode === 'preset' ? { durationMinutes } : { endTime }),
          reason: reason.trim() || null,
        });
        toast.success(`Rescheduled ${savedForCallback.appointmentCode}.`);
      } else if (mode === 'edit' && appointment) {
        savedForCallback = await updateAppointmentApi(appointment.id, {
          status:
            appointment.status === 'SCHEDULED' && status === 'CONFIRMED' ? 'CONFIRMED' : undefined,
          reason: reason.trim() || null,
          notes: notes.trim() || null,
        });
        toast.success(`Updated ${savedForCallback.appointmentCode}.`);
      } else if (effectiveDates.length > 1) {
        const result = await createBatchAppointmentsApi({
          patientId,
          ...(canSelectDoctor && doctorId ? { doctorId } : {}),
          dates: effectiveDates,
          startTime,
          ...(durationMode === 'preset' ? { durationMinutes } : { endTime }),
          status,
          reason: reason.trim() || null,
          notes: notes.trim() || null,
          skipConflicts,
        });
        savedForCallback = result.created[0]!;
        if (result.skippedDates.length > 0) {
          toast.success(
            `Scheduled ${result.created.length} visit(s). Skipped ${result.skippedDates.length} conflict(s).`,
          );
        } else {
          toast.success(`Scheduled ${result.created.length} visits successfully.`);
        }
      } else {
        savedForCallback = await createAppointmentApi({
          patientId,
          ...(canSelectDoctor && doctorId ? { doctorId } : {}),
          appointmentDate: effectiveDates[0]!,
          startTime,
          ...(durationMode === 'preset' ? { durationMinutes } : { endTime }),
          status,
          reason: reason.trim() || null,
          notes: notes.trim() || null,
        });
        toast.success(`Scheduled ${savedForCallback.appointmentCode}.`);
      }

      onSaved(savedForCallback);
      onClose();
    } catch (err) {
      if (axios.isAxiosError<ApiErrorPayload>(err)) {
        const details = err.response?.data?.error?.details as
          | { conflictingDates?: string[] }
          | undefined;
        if (details?.conflictingDates?.length) {
          setConflictDates(details.conflictingDates);
        }
      }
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

  const shiftPickerMonth = (delta: number) => {
    const [y, m] = pickerMonth.split('-').map(Number);
    setPickerMonth(toYmd(new Date(y!, m! - 1 + delta, 1)));
  };

  return (
    <>
      <Modal
        open={open}
        onClose={saving ? () => undefined : onClose}
        title={title}
        subtitle={
          appointment
            ? `${appointment.patientName} (${appointment.patientCode}) · Dr. ${appointment.doctorName}`
            : 'Asia/Kolkata practice time · Book 1 date or up to 60 dates at once.'
        }
        maxWidthClass="max-w-xl"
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
                    onChange={(e) => {
                      setDoctorId(e.target.value);
                      setAvailability(null);
                      setConflictDates([]);
                    }}
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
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
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-600">
                    Patient (server search) *
                  </label>
                  {canCreatePatient ? (
                    <button
                      type="button"
                      onClick={() => {
                        setQpDoctorId(doctorId || doctors[0]?.id || user?.id || '');
                        setQuickPatientOpen(true);
                      }}
                      className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-700 hover:bg-teal-100"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Quick Add Patient
                    </button>
                  ) : null}
                </div>

                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={patientSearch}
                    onChange={(e) => setPatientSearch(e.target.value)}
                    placeholder="Type patient name, code, or phone..."
                    className="min-h-[40px] w-full rounded-xl border border-slate-200 py-1.5 pr-3 pl-8 text-xs focus:border-teal-500 focus:outline-none"
                  />
                </div>

                <select
                  required
                  value={patientId}
                  onChange={(e) => {
                    if (e.target.value === '__QUICK_ADD__') {
                      setQpDoctorId(doctorId || doctors[0]?.id || user?.id || '');
                      setQuickPatientOpen(true);
                      return;
                    }
                    setPatientId(e.target.value);
                  }}
                  className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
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
                  {canCreatePatient ? (
                    <option value="__QUICK_ADD__">+ Add New Patient...</option>
                  ) : null}
                </select>
              </div>
            </>
          ) : null}

          {mode === 'create' ? (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <CalendarDays className="h-3.5 w-3.5 text-teal-600" />
                  Schedule Dates *
                </span>
                <div className="inline-flex w-full rounded-xl border border-slate-200 bg-white p-0.5 sm:w-auto">
                  {(
                    [
                      { key: 'single', label: 'Single' },
                      { key: 'multiple', label: 'Multi-Date' },
                      { key: 'range', label: 'Date Range' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => {
                        setDateMode(opt.key);
                        setAvailability(null);
                        setConflictDates([]);
                      }}
                      className={`flex-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition sm:flex-initial ${
                        dateMode === opt.key
                          ? 'bg-teal-600 text-white shadow-2xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {dateMode === 'single' ? (
                <div>
                  <input
                    type="date"
                    required
                    value={appointmentDate}
                    onChange={(e) => {
                      setAppointmentDate(e.target.value);
                      setAvailability(null);
                    }}
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
                  />
                </div>
              ) : dateMode === 'multiple' ? (
                <div className="space-y-2.5">
                  <div className="rounded-xl border border-slate-200 bg-white p-2.5">
                    <div className="mb-2 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => shiftPickerMonth(-1)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                        aria-label="Previous month"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <span className="text-xs font-bold text-slate-800">
                        {miniMonth.monthLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => shiftPickerMonth(1)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                        aria-label="Next month"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold uppercase text-slate-400">
                      {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
                        <div key={i} className="py-1">
                          {d}
                        </div>
                      ))}
                    </div>
                    <div className="grid grid-cols-7 gap-1">
                      {miniMonth.cells.map((ymd) => {
                        const [, m, dayNum] = ymd.split('-').map(Number);
                        const inMonth = m! - 1 === miniMonth.monthIndex;
                        const isPicked = selectedDates.includes(ymd);
                        const hasConflict = conflictDates.includes(ymd);
                        return (
                          <button
                            key={ymd}
                            type="button"
                            onClick={() => toggleMultiDate(ymd)}
                            className={`flex h-9 w-full items-center justify-center rounded-lg text-xs font-semibold transition ${
                              hasConflict
                                ? 'bg-rose-600 text-white ring-2 ring-rose-300'
                                : isPicked
                                  ? 'bg-teal-600 text-white shadow-2xs'
                                  : inMonth
                                    ? 'bg-slate-50 text-slate-800 hover:bg-teal-50 hover:text-teal-700'
                                    : 'text-slate-300 hover:bg-slate-50'
                            }`}
                          >
                            {dayNum}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-2.5">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                        From Date *
                      </label>
                      <input
                        type="date"
                        value={rangeFrom}
                        onChange={(e) => {
                          setRangeFrom(e.target.value);
                          setExcludedRangeDates([]);
                          setAvailability(null);
                          setConflictDates([]);
                        }}
                        className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                        To Date *
                      </label>
                      <input
                        type="date"
                        min={rangeFrom}
                        value={rangeTo}
                        onChange={(e) => {
                          setRangeTo(e.target.value);
                          setExcludedRangeDates([]);
                          setAvailability(null);
                          setConflictDates([]);
                        }}
                        className="min-h-[40px] w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <span className="mb-1 block text-[11px] font-semibold text-slate-500">
                      Include Days of Week
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {WEEKDAYS.map((wd) => {
                        const active = rangeDaysOfWeek.includes(wd.value);
                        return (
                          <button
                            key={wd.value}
                            type="button"
                            onClick={() => toggleWeekday(wd.value)}
                            className={`min-h-[32px] rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                              active
                                ? 'bg-teal-600 text-white'
                                : 'border border-slate-200 bg-white text-slate-600'
                            }`}
                          >
                            {wd.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {dateMode !== 'single' ? (
                <div className="space-y-2 border-t border-slate-200 pt-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-700">
                      Selected Dates ({effectiveDates.length})
                    </span>
                    <label className="inline-flex cursor-pointer items-center gap-1.5 text-slate-600">
                      <input
                        type="checkbox"
                        checked={skipConflicts}
                        onChange={(e) => setSkipConflicts(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-teal-600"
                      />
                      Skip conflicting dates
                    </label>
                  </div>
                  {effectiveDates.length === 0 ? (
                    <p className="text-xs text-rose-600">No dates currently selected.</p>
                  ) : (
                    <div className="flex max-h-24 flex-wrap gap-1.5 overflow-y-auto">
                      {effectiveDates.map((d) => {
                        const isConflict = conflictDates.includes(d);
                        const perDateAvail = availability?.perDate?.[d];
                        return (
                          <span
                            key={d}
                            className={`inline-flex items-center gap-1 rounded-lg px-2 py-1 font-mono text-[11px] font-semibold ${
                              isConflict || perDateAvail === false
                                ? 'bg-rose-100 text-rose-800 ring-1 ring-rose-300'
                                : perDateAvail === true
                                  ? 'bg-emerald-100 text-emerald-800 ring-1 ring-emerald-300'
                                  : 'bg-white text-slate-700 ring-1 ring-slate-200'
                            }`}
                          >
                            {d}
                            <button
                              type="button"
                              onClick={() => {
                                if (dateMode === 'multiple') {
                                  toggleMultiDate(d);
                                } else {
                                  setExcludedRangeDates((prev) => [...prev, d]);
                                }
                              }}
                              className="rounded p-0.5 hover:bg-black/10"
                              aria-label={`Remove ${d}`}
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          ) : mode === 'reschedule' ? (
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
                className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>
          ) : null}

          {mode === 'create' || mode === 'reschedule' ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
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
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    End Time (IST)
                  </label>
                  <input
                    type="time"
                    disabled={durationMode === 'preset'}
                    value={endTime}
                    onChange={(e) => {
                      setDurationMode('custom');
                      setEndTime(e.target.value);
                      setAvailability(null);
                    }}
                    className="min-h-[42px] w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm disabled:bg-slate-100"
                  />
                </div>
              </div>

              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-600">Duration Presets</span>
                  <button
                    type="button"
                    onClick={handleCheckAvailability}
                    className="text-xs font-semibold text-teal-700 hover:underline"
                  >
                    Check Availability{effectiveDates.length > 1 ? ` (${effectiveDates.length})` : ''}
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {DURATION_PRESETS.map((p) => (
                    <button
                      key={p.value}
                      type="button"
                      onClick={() => {
                        setDurationMode('preset');
                        setDurationMinutes(p.value);
                        setAvailability(null);
                      }}
                      className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold ${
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
                    className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold ${
                      durationMode === 'custom'
                        ? 'bg-teal-600 text-white'
                        : 'bg-white text-slate-600 ring-1 ring-slate-200'
                    }`}
                  >
                    Custom
                  </button>
                </div>

                {availability ? (
                  <div
                    className={`flex items-start gap-1.5 text-xs font-medium ${
                      availability.available ? 'text-emerald-700' : 'text-rose-600'
                    }`}
                  >
                    {availability.available ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    ) : (
                      <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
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
                className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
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
              className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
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

          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:justify-end sm:gap-3">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="min-h-[42px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                saving ||
                (mode === 'create' && (!patientId || effectiveDates.length === 0))
              }
              className="min-h-[42px] rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
            >
              {saving
                ? 'Saving...'
                : mode === 'reschedule'
                  ? 'Confirm Reschedule'
                  : mode === 'edit'
                    ? 'Save Changes'
                    : effectiveDates.length > 1
                      ? `Schedule ${effectiveDates.length} Visits`
                      : 'Schedule Visit'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={quickPatientOpen}
        onClose={qpSaving ? () => undefined : () => setQuickPatientOpen(false)}
        title="Quick Add Patient"
        subtitle="Create a patient record with minimal details and select immediately."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleQuickPatientSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Full Name *
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={qpFullName}
              onChange={(e) => setQpFullName(e.target.value)}
              placeholder="e.g. Aarav Verma"
              className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Phone (optional)
            </label>
            <input
              type="tel"
              value={qpPhone}
              onChange={(e) => setQpPhone(e.target.value)}
              placeholder="+919876543210"
              className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>

          {canAssignPatientDoctor && doctors.length > 0 ? (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Primary Doctor
              </label>
              <select
                value={qpDoctorId}
                onChange={(e) => setQpDoctorId(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              >
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.fullName}
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-3 sm:flex-row sm:justify-end">
            <button
              type="button"
              disabled={qpSaving}
              onClick={() => setQuickPatientOpen(false)}
              className="min-h-[42px] rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={qpSaving}
              className="min-h-[42px] rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
            >
              {qpSaving ? 'Adding...' : 'Create & Select Patient'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
