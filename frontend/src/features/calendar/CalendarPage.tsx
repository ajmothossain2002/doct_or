import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Receipt,
} from 'lucide-react';
import { EmptyState } from '../../shared/components/EmptyState';
import { ErrorState } from '../../shared/components/ErrorState';
import { LoadingState } from '../../shared/components/LoadingState';
import { StatusBadge } from '../../shared/components/StatusBadge';
import type {
  AppointmentRecord,
  AppointmentStatus,
  PatientRecord,
  UserRecord,
} from '../../shared/types/api';
import { getApiErrorMessage } from '../../shared/utils/date';
import { hasPermission, useAuthStore } from '../auth/auth.store';
import { listAssignableDoctorsApi, listPatientsApi } from '../patients/patients.api';
import { AppointmentFormModal } from './AppointmentFormModal';
import { listAppointmentsApi } from './calendar.api';

type ViewMode = 'month' | 'week' | 'day' | 'list';

function toYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(ymd: string, delta: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(y!, (m! - 1), d! + delta);
  return toYmd(dt);
}

function getWeekBounds(anchorYmd: string): { start: string; end: string; days: string[] } {
  const [y, m, d] = anchorYmd.split('-').map(Number);
  const dt = new Date(y!, m! - 1, d!);
  const weekday = dt.getDay();
  const startDt = new Date(y!, m! - 1, d! - weekday);
  const days: string[] = [];
  for (let i = 0; i < 7; i++) {
    const cur = new Date(startDt.getFullYear(), startDt.getMonth(), startDt.getDate() + i);
    days.push(toYmd(cur));
  }
  return { start: days[0]!, end: days[6]!, days };
}

function getMonthGrid(anchorYmd: string): {
  start: string;
  end: string;
  monthIndex: number;
  cells: string[];
} {
  const [y, m] = anchorYmd.split('-').map(Number);
  const first = new Date(y!, m! - 1, 1);
  const last = new Date(y!, m!, 0);
  const gridStart = new Date(y!, m! - 1, 1 - first.getDay());
  const totalCells = Math.ceil((first.getDay() + last.getDate()) / 7) * 7;
  const cells: string[] = [];
  for (let i = 0; i < totalCells; i++) {
    cells.push(toYmd(new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i)));
  }
  return {
    start: cells[0]!,
    end: cells[cells.length - 1]!,
    monthIndex: m! - 1,
    cells,
  };
}

function statusVariant(status: AppointmentStatus): 'emerald' | 'sky' | 'amber' | 'rose' | 'slate' {
  switch (status) {
    case 'COMPLETED':
      return 'emerald';
    case 'CONFIRMED':
      return 'sky';
    case 'SCHEDULED':
      return 'amber';
    case 'CANCELLED':
      return 'rose';
    default:
      return 'slate';
  }
}

export function CalendarPage() {
  const { user } = useAuthStore();
  const canCreate = hasPermission(user, 'calendar.create');
  const canInvoice = hasPermission(user, 'invoices.create');
  const isAdminScope = hasPermission(user, 'users.view');

  const todayYmd = useMemo(() => toYmd(new Date()), []);
  const [viewMode, setViewMode] = useState<ViewMode>('week');
  const [anchorDate, setAnchorDate] = useState(todayYmd);
  const [statusFilter, setStatusFilter] = useState<AppointmentStatus | ''>('');
  const [doctorFilter, setDoctorFilter] = useState('');

  const [appointments, setAppointments] = useState<AppointmentRecord[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [doctors, setDoctors] = useState<UserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [selectedAppt, setSelectedAppt] = useState<AppointmentRecord | null>(null);
  const [modalDate, setModalDate] = useState(todayYmd);

  const dateRange = useMemo(() => {
    if (viewMode === 'day') return { start: anchorDate, end: anchorDate };
    if (viewMode === 'week') {
      const w = getWeekBounds(anchorDate);
      return { start: w.start, end: w.end };
    }
    if (viewMode === 'month') {
      const m = getMonthGrid(anchorDate);
      return { start: m.start, end: m.end };
    }
    return { start: addDays(anchorDate, -14), end: addDays(anchorDate, 60) };
  }, [viewMode, anchorDate]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [appts, patsRes, docs] = await Promise.all([
        listAppointmentsApi({
          startDate: dateRange.start,
          endDate: dateRange.end,
          status: statusFilter,
          doctorId: isAdminScope && doctorFilter ? doctorFilter : undefined,
        }),
        listPatientsApi({ page: 1, limit: 100 }).catch(() => ({ data: [] as PatientRecord[] })),
        isAdminScope ? listAssignableDoctorsApi().catch(() => []) : Promise.resolve([]),
      ]);
      setAppointments(appts);
      setPatients(patsRes.data);
      setDoctors(docs);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load calendar appointments.'));
    } finally {
      setLoading(false);
    }
  }, [dateRange.start, dateRange.end, statusFilter, doctorFilter, isAdminScope]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const shiftPeriod = (direction: -1 | 1) => {
    if (viewMode === 'day') {
      setAnchorDate(addDays(anchorDate, direction));
    } else if (viewMode === 'week') {
      setAnchorDate(addDays(anchorDate, direction * 7));
    } else {
      const [y, m] = anchorDate.split('-').map(Number);
      const next = new Date(y!, (m! - 1) + direction, 1);
      setAnchorDate(toYmd(next));
    }
  };

  const openSchedule = (dateStr: string) => {
    setSelectedAppt(null);
    setModalDate(dateStr);
    setModalOpen(true);
  };

  const openEdit = (appt: AppointmentRecord) => {
    setSelectedAppt(appt);
    setModalDate(appt.appointmentDate);
    setModalOpen(true);
  };

  const monthGrid = useMemo(() => getMonthGrid(anchorDate), [anchorDate]);
  const weekGrid = useMemo(() => getWeekBounds(anchorDate), [anchorDate]);

  const byDate = useMemo(() => {
    const map = new Map<string, AppointmentRecord[]>();
    for (const appt of appointments) {
      const arr = map.get(appt.appointmentDate) ?? [];
      arr.push(appt);
      map.set(appt.appointmentDate, arr);
    }
    return map;
  }, [appointments]);

  const headerLabel = useMemo(() => {
    const [y, m, d] = anchorDate.split('-').map(Number);
    const dt = new Date(y!, m! - 1, d!);
    if (viewMode === 'month') {
      return dt.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    }
    if (viewMode === 'day') {
      return dt.toLocaleDateString('en-IN', {
        weekday: 'long',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    }
    return `${dateRange.start} to ${dateRange.end}`;
  }, [anchorDate, viewMode, dateRange]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Calendar &amp; Appointments</h1>
          <p className="mt-1 text-sm text-slate-500">
            Schedule patient visits, track attendance, and prevent overlapping slots.
          </p>
        </div>
        {canCreate ? (
          <button
            type="button"
            onClick={() => openSchedule(anchorDate)}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-teal-700"
          >
            <Plus className="h-4 w-4" />
            Schedule Visit
          </button>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
            {(['month', 'week', 'day', 'list'] as ViewMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                  viewMode === mode
                    ? 'bg-white text-teal-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => shiftPeriod(-1)}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
              aria-label="Previous period"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setAnchorDate(todayYmd)}
              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => shiftPeriod(1)}
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
              aria-label="Next period"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <span className="ml-1 text-sm font-semibold text-slate-800">{headerLabel}</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as AppointmentStatus | '')}
            className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 focus:border-teal-500 focus:outline-none"
          >
            <option value="">All Statuses</option>
            <option value="SCHEDULED">SCHEDULED</option>
            <option value="CONFIRMED">CONFIRMED</option>
            <option value="COMPLETED">COMPLETED</option>
            <option value="CANCELLED">CANCELLED</option>
            <option value="NO_SHOW">NO_SHOW</option>
          </select>

          {isAdminScope ? (
            <select
              value={doctorFilter}
              onChange={(e) => setDoctorFilter(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 focus:border-teal-500 focus:outline-none"
            >
              <option value="">All Doctors</option>
              {doctors.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.fullName}
                </option>
              ))}
            </select>
          ) : null}
        </div>
      </div>

      {loading ? (
        <LoadingState label="Loading appointments..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : viewMode === 'month' ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="grid grid-cols-7 border-b border-slate-100 bg-slate-50 text-center text-xs font-semibold uppercase tracking-wide text-slate-500">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
              <div key={d} className="py-2.5">
                {d}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7 divide-x divide-y divide-slate-100">
            {monthGrid.cells.map((ymd) => {
              const [, m, dayNum] = ymd.split('-').map(Number);
              const inCurrentMonth = (m! - 1) === monthGrid.monthIndex;
              const dayAppts = byDate.get(ymd) ?? [];
              const isToday = ymd === todayYmd;

              return (
                <div
                  key={ymd}
                  className={`min-h-28 p-2 ${inCurrentMonth ? 'bg-white' : 'bg-slate-50/70 text-slate-400'}`}
                >
                  <div className="mb-1.5 flex items-center justify-between">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                        isToday ? 'bg-teal-600 text-white' : ''
                      }`}
                    >
                      {dayNum}
                    </span>
                    {canCreate ? (
                      <button
                        type="button"
                        onClick={() => openSchedule(ymd)}
                        className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-teal-700"
                        title={`Schedule on ${ymd}`}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                  <div className="space-y-1">
                    {dayAppts.slice(0, 3).map((appt) => (
                      <button
                        key={appt.id}
                        type="button"
                        onClick={() => openEdit(appt)}
                        className="block w-full truncate rounded-md bg-teal-50 px-1.5 py-1 text-left text-[11px] font-medium text-teal-900 hover:bg-teal-100"
                      >
                        {appt.startTime.slice(0, 5)} {appt.patientName}
                      </button>
                    ))}
                    {dayAppts.length > 3 ? (
                      <button
                        type="button"
                        onClick={() => {
                          setAnchorDate(ymd);
                          setViewMode('day');
                        }}
                        className="text-[11px] font-semibold text-sky-700 hover:underline"
                      >
                        +{dayAppts.length - 3} more
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : viewMode === 'week' ? (
        <div className="grid gap-3 md:grid-cols-7">
          {weekGrid.days.map((ymd) => {
            const dayAppts = byDate.get(ymd) ?? [];
            const isToday = ymd === todayYmd;
            const label = new Date(`${ymd}T00:00:00`).toLocaleDateString('en-IN', {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
            });

            return (
              <div
                key={ymd}
                className={`flex min-h-64 flex-col rounded-2xl border p-3 ${
                  isToday ? 'border-teal-300 bg-teal-50/20' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="mb-3 flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className={`text-xs font-bold ${isToday ? 'text-teal-700' : 'text-slate-700'}`}>
                    {label}
                  </span>
                  {canCreate ? (
                    <button
                      type="button"
                      onClick={() => openSchedule(ymd)}
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-teal-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
                <div className="space-y-2">
                  {dayAppts.length === 0 ? (
                    <p className="text-xs text-slate-400">No visits</p>
                  ) : (
                    dayAppts.map((appt) => (
                      <button
                        key={appt.id}
                        type="button"
                        onClick={() => openEdit(appt)}
                        className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-left shadow-2xs transition hover:border-teal-300"
                      >
                        <div className="font-mono text-[11px] font-semibold text-teal-700">
                          {appt.startTime.slice(0, 5)}–{appt.endTime.slice(0, 5)}
                        </div>
                        <div className="mt-0.5 truncate text-xs font-semibold text-slate-900">
                          {appt.patientName}
                        </div>
                        <div className="mt-1">
                          <StatusBadge variant={statusVariant(appt.status)}>{appt.status}</StatusBadge>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : appointments.length === 0 ? (
        <EmptyState
          title="No appointments in this range"
          description="Schedule a patient visit or adjust your date/status filters."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Date &amp; Time</th>
                  <th className="px-5 py-3.5">Patient</th>
                  <th className="px-5 py-3.5">Doctor</th>
                  <th className="px-5 py-3.5">Reason</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {appointments.map((appt) => (
                  <tr key={appt.id} className="hover:bg-slate-50/60">
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <div className="font-semibold text-slate-900">{appt.appointmentDate}</div>
                      <div className="font-mono text-xs text-slate-500">
                        {appt.startTime.slice(0, 5)}–{appt.endTime.slice(0, 5)}
                      </div>
                    </td>
                    <td className="px-5 py-3.5">
                      <Link
                        to={`/patients/${appt.patientId}`}
                        className="font-semibold text-slate-900 hover:text-teal-700"
                      >
                        {appt.patientName}
                      </Link>
                      <div className="font-mono text-xs text-slate-400">{appt.patientCode}</div>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">{appt.doctorName}</td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">{appt.reason || '—'}</td>
                    <td className="px-5 py-3.5">
                      <StatusBadge variant={statusVariant(appt.status)}>{appt.status}</StatusBadge>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(appt)}
                          className="rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                        >
                          Manage
                        </button>
                        {canInvoice && appt.status !== 'CANCELLED' ? (
                          <Link
                            to={`/invoices?appointmentId=${appt.id}`}
                            className="inline-flex items-center gap-1 rounded-lg bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-800 hover:bg-teal-100"
                          >
                            <Receipt className="h-3.5 w-3.5" />
                            Invoice
                          </Link>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <AppointmentFormModal
        open={modalOpen}
        appointment={selectedAppt}
        defaultDate={modalDate}
        patients={patients}
        onClose={() => setModalOpen(false)}
        onSaved={() => void loadData()}
      />
    </div>
  );
}
