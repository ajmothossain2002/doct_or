import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, List, Plus, Search } from 'lucide-react';
import { EmptyState } from '../../shared/components/EmptyState';
import { ErrorState } from '../../shared/components/ErrorState';
import { LoadingState } from '../../shared/components/LoadingState';
import { StatusBadge } from '../../shared/components/StatusBadge';
import type {
  AppointmentStatus,
  CalendarEventSummary,
  UserRecord,
} from '../../shared/types/api';
import { getApiErrorMessage } from '../../shared/utils/date';
import { hasAnyPermission, hasPermission, useAuthStore } from '../auth/auth.store';
import { listAssignableDoctorsApi } from '../patients/patients.api';
import { AppointmentFormModal } from './AppointmentFormModal';
import { listCalendarEventsApi } from './calendar.api';

type ViewMode = 'month' | 'week' | 'day' | 'list';

function toYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(ymd: string, delta: number): string {
  const [y, m, d] = ymd.split('-').map(Number);
  return toYmd(new Date(y!, m! - 1, d! + delta));
}

function getWeekBounds(anchorYmd: string): { start: string; end: string; days: string[] } {
  const [y, m, d] = anchorYmd.split('-').map(Number);
  const dt = new Date(y!, m! - 1, d!);
  const startDt = new Date(y!, m! - 1, d! - dt.getDay());
  const days: string[] = [];
  for (let i = 0; i < 7; i++) {
    days.push(toYmd(new Date(startDt.getFullYear(), startDt.getMonth(), startDt.getDate() + i)));
  }
  return { start: days[0]!, end: days[6]!, days };
}

function getMonthGrid(anchorYmd: string) {
  const [y, m] = anchorYmd.split('-').map(Number);
  const first = new Date(y!, m! - 1, 1);
  const last = new Date(y!, m!, 0);
  const gridStart = new Date(y!, m! - 1, 1 - first.getDay());
  const totalCells = Math.ceil((first.getDay() + last.getDate()) / 7) * 7;
  const cells: string[] = [];
  for (let i = 0; i < totalCells; i++) {
    cells.push(toYmd(new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + i)));
  }
  return { start: cells[0]!, end: cells[cells.length - 1]!, monthIndex: m! - 1, cells };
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

const DAY_SLOTS = [
  '09:00',
  '09:30',
  '10:00',
  '10:30',
  '11:00',
  '11:30',
  '12:00',
  '14:00',
  '14:30',
  '15:00',
  '15:30',
  '16:00',
  '16:30',
  '17:00',
];

export function CalendarPage() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const canCreate = hasAnyPermission(user, ['appointments.create', 'calendar.create']);
  const canViewAll = hasAnyPermission(user, ['appointments.view_all', 'users.view']);
  const canFetchDoctors = hasPermission(user, 'users.view');

  const todayYmd = useMemo(() => toYmd(new Date()), []);
  const [viewMode, setViewMode] = useState<ViewMode>('week');
  const [anchorDate, setAnchorDate] = useState(todayYmd);
  const [statusFilter, setStatusFilter] = useState<AppointmentStatus | ''>('');
  const [doctorFilter, setDoctorFilter] = useState('');
  const [search, setSearch] = useState('');

  const [events, setEvents] = useState<CalendarEventSummary[]>([]);
  const [doctors, setDoctors] = useState<UserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [modalDate, setModalDate] = useState(todayYmd);
  const [modalStartTime, setModalStartTime] = useState('10:00');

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
    return { start: anchorDate, end: addDays(anchorDate, 30) };
  }, [viewMode, anchorDate]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [evts, docs] = await Promise.all([
        listCalendarEventsApi({
          from: dateRange.start,
          to: dateRange.end,
          view: viewMode === 'list' ? undefined : viewMode,
          status: statusFilter,
          doctorId: canViewAll && doctorFilter ? doctorFilter : undefined,
          search: search.trim() || undefined,
        }),
        canFetchDoctors ? listAssignableDoctorsApi().catch(() => []) : Promise.resolve([]),
      ]);
      setEvents(evts);
      setDoctors(docs);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load calendar events.'));
    } finally {
      setLoading(false);
    }
  }, [dateRange.start, dateRange.end, viewMode, statusFilter, doctorFilter, search, canViewAll, canFetchDoctors]);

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
      setAnchorDate(toYmd(new Date(y!, m! - 1 + direction, 1)));
    }
  };

  const openSlotModal = (dateStr: string, startStr = '10:00') => {
    setModalDate(dateStr);
    setModalStartTime(startStr);
    setCreateOpen(true);
  };

  const monthGrid = useMemo(() => getMonthGrid(anchorDate), [anchorDate]);
  const weekGrid = useMemo(() => getWeekBounds(anchorDate), [anchorDate]);

  const byDate = useMemo(() => {
    const map = new Map<string, CalendarEventSummary[]>();
    for (const evt of events) {
      const arr = map.get(evt.appointmentDate) ?? [];
      arr.push(evt);
      map.set(evt.appointmentDate, arr);
    }
    return map;
  }, [events]);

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
          <h1 className="text-2xl font-bold text-slate-900">Doctor Calendar</h1>
          <p className="mt-1 text-sm text-slate-500">
            View schedule across Month, Week, Day, or chronological List (Asia/Kolkata).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/appointments"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            <List className="h-4 w-4" />
            All Appointments
          </Link>
          {canCreate ? (
            <button
              type="button"
              onClick={() => openSlotModal(anchorDate)}
              className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-teal-700"
            >
              <Plus className="h-4 w-4" />
              Schedule Visit
            </button>
          ) : null}
        </div>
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
          <div className="relative w-full sm:w-auto">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Patient / code / phone..."
              className="w-full rounded-xl border border-slate-200 py-1.5 pr-2.5 pl-8 text-xs focus:border-teal-500 focus:outline-none sm:w-44"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as AppointmentStatus | '')}
            className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 sm:w-auto"
          >
            <option value="">All Statuses</option>
            <option value="SCHEDULED">SCHEDULED</option>
            <option value="CONFIRMED">CONFIRMED</option>
            <option value="COMPLETED">COMPLETED</option>
            <option value="CANCELLED">CANCELLED</option>
            <option value="NO_SHOW">NO_SHOW</option>
          </select>

          {canViewAll ? (
            <select
              value={doctorFilter}
              onChange={(e) => setDoctorFilter(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 sm:w-auto"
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
        <LoadingState label="Loading calendar..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : viewMode === 'month' ? (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <div className="min-w-[680px]">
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
                  const inMonth = m! - 1 === monthGrid.monthIndex;
                  const dayEvts = byDate.get(ymd) ?? [];
                  const isToday = ymd === todayYmd;

                  return (
                    <div
                      key={ymd}
                      className={`min-h-28 p-2 ${inMonth ? 'bg-white' : 'bg-slate-50/70 text-slate-400'}`}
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
                            onClick={() => openSlotModal(ymd)}
                            className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-teal-700"
                            title={`Schedule on ${ymd}`}
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                      <div className="space-y-1">
                        {dayEvts.slice(0, 3).map((evt) => (
                          <button
                            key={evt.id}
                            type="button"
                            onClick={() => navigate(`/appointments/${evt.id}`)}
                            className="block w-full truncate rounded-md bg-teal-50 px-1.5 py-1 text-left text-[11px] font-medium text-teal-900 hover:bg-teal-100"
                          >
                            {evt.startTime.slice(0, 5)} {evt.patientName} · {evt.status}
                          </button>
                        ))}
                        {dayEvts.length > 3 ? (
                          <button
                            type="button"
                            onClick={() => {
                              setAnchorDate(ymd);
                              setViewMode('day');
                            }}
                            className="text-[11px] font-semibold text-sky-700 hover:underline"
                          >
                            +{dayEvts.length - 3} more
                          </button>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      ) : viewMode === 'week' ? (
        <div className="grid gap-3 md:grid-cols-7">
          {weekGrid.days.map((ymd) => {
            const dayEvts = byDate.get(ymd) ?? [];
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
                      onClick={() => openSlotModal(ymd)}
                      className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-teal-700"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
                <div className="space-y-2">
                  {dayEvts.length === 0 ? (
                    <p className="text-xs text-slate-400">No visits</p>
                  ) : (
                    dayEvts.map((evt) => (
                      <button
                        key={evt.id}
                        type="button"
                        onClick={() => navigate(`/appointments/${evt.id}`)}
                        className="w-full rounded-xl border border-slate-200 bg-white p-2.5 text-left shadow-2xs transition hover:border-teal-300"
                      >
                        <div className="font-mono text-[11px] font-semibold text-teal-700">
                          {evt.startTime.slice(0, 5)}–{evt.endTime.slice(0, 5)}
                        </div>
                        <div className="mt-0.5 truncate text-xs font-semibold text-slate-900">
                          {evt.patientName}
                        </div>
                        {evt.reason ? (
                          <div className="truncate text-[11px] text-slate-500">{evt.reason}</div>
                        ) : null}
                        <div className="mt-1">
                          <StatusBadge variant={statusVariant(evt.status)}>{evt.status}</StatusBadge>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : viewMode === 'day' ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-800">
              Day Schedule ({events.length} visits)
            </h2>
            {canCreate ? (
              <span className="text-xs text-slate-400">Click an open slot to schedule</span>
            ) : null}
          </div>
          <div className="divide-y divide-slate-100">
            {DAY_SLOTS.map((slot) => {
              const slotEvts = events.filter((e) => e.startTime.slice(0, 5) === slot);
              return (
                <div key={slot} className="flex items-start gap-2.5 py-2.5 sm:gap-4">
                  <div className="w-12 shrink-0 pt-1 font-mono text-xs font-semibold text-slate-500 sm:w-16">
                    {slot}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    {slotEvts.length > 0 ? (
                      slotEvts.map((evt) => (
                        <button
                          key={evt.id}
                          type="button"
                          onClick={() => navigate(`/appointments/${evt.id}`)}
                          className="flex w-full flex-col items-start justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/50 px-3.5 py-2 text-left hover:bg-teal-50 sm:flex-row sm:items-center"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-slate-900">
                              {evt.patientName}{' '}
                              <span className="font-mono text-xs text-slate-500">
                                ({evt.appointmentCode})
                              </span>
                            </div>
                            <div className="text-xs text-slate-600">
                              {evt.startTime.slice(0, 5)}–{evt.endTime.slice(0, 5)}
                              {evt.reason ? ` · ${evt.reason}` : ''}
                            </div>
                          </div>
                          <StatusBadge variant={statusVariant(evt.status)}>{evt.status}</StatusBadge>
                        </button>
                      ))
                    ) : canCreate ? (
                      <button
                        type="button"
                        onClick={() => openSlotModal(anchorDate, slot)}
                        className="w-full rounded-xl border border-dashed border-slate-200 px-3 py-1.5 text-left text-xs text-slate-400 hover:border-teal-300 hover:bg-teal-50/30 hover:text-teal-700"
                      >
                        + Open slot ({slot})
                      </button>
                    ) : (
                      <div className="py-1.5 text-xs text-slate-300">Available</div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : events.length === 0 ? (
        <EmptyState
          title="No upcoming appointments in range"
          description="Schedule a patient visit or adjust your filters."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Code</th>
                  <th className="px-5 py-3.5">Date &amp; Time</th>
                  <th className="px-5 py-3.5">Patient</th>
                  {canViewAll ? <th className="px-5 py-3.5">Doctor</th> : null}
                  <th className="px-5 py-3.5">Reason</th>
                  <th className="px-5 py-3.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {events.map((evt) => (
                  <tr
                    key={evt.id}
                    onClick={() => navigate(`/appointments/${evt.id}`)}
                    className="cursor-pointer hover:bg-slate-50/60"
                  >
                    <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-700">
                      {evt.appointmentCode}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3.5">
                      <div className="font-semibold text-slate-900">{evt.appointmentDate}</div>
                      <div className="font-mono text-xs text-slate-500">
                        {evt.startTime.slice(0, 5)}–{evt.endTime.slice(0, 5)}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 font-medium text-slate-900">
                      {evt.patientName}
                    </td>
                    {canViewAll ? (
                      <td className="px-5 py-3.5 text-xs text-slate-600">{evt.doctorName}</td>
                    ) : null}
                    <td className="px-5 py-3.5 text-xs text-slate-600">{evt.reason || '—'}</td>
                    <td className="px-5 py-3.5">
                      <StatusBadge variant={statusVariant(evt.status)}>{evt.status}</StatusBadge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <AppointmentFormModal
        open={createOpen}
        mode="create"
        appointment={null}
        defaultDate={modalDate}
        defaultStartTime={modalStartTime}
        doctors={doctors}
        onClose={() => setCreateOpen(false)}
        onSaved={() => void loadData()}
      />
    </div>
  );
}
