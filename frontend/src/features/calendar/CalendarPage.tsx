import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CalendarCheck2,
  ChevronLeft,
  ChevronRight,
  List,
  Plus,
  Search,
  X,
} from 'lucide-react';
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

function dotColorClass(status: AppointmentStatus): string {
  switch (status) {
    case 'COMPLETED':
      return 'bg-emerald-500';
    case 'CONFIRMED':
      return 'bg-sky-500';
    case 'SCHEDULED':
      return 'bg-amber-500';
    case 'CANCELLED':
      return 'bg-rose-400';
    default:
      return 'bg-slate-400';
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
  const [viewMode, setViewMode] = useState<ViewMode>('month');
  const [anchorDate, setAnchorDate] = useState(todayYmd);
  const [selectedMobileDate, setSelectedMobileDate] = useState(todayYmd);
  const [statusFilter, setStatusFilter] = useState<AppointmentStatus | ''>('');
  const [doctorFilter, setDoctorFilter] = useState('');
  const [search, setSearch] = useState('');

  // Multi-date selection directly from the month grid
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [multiSelectedDates, setMultiSelectedDates] = useState<string[]>([]);

  const [events, setEvents] = useState<CalendarEventSummary[]>([]);
  const [doctors, setDoctors] = useState<UserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [modalDate, setModalDate] = useState(todayYmd);
  const [modalStartTime, setModalStartTime] = useState('10:00');
  const [modalMultiDates, setModalMultiDates] = useState<string[] | undefined>(undefined);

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
      const next = addDays(anchorDate, direction);
      setAnchorDate(next);
      setSelectedMobileDate(next);
    } else if (viewMode === 'week') {
      const next = addDays(anchorDate, direction * 7);
      setAnchorDate(next);
      setSelectedMobileDate(next);
    } else {
      const [y, m] = anchorDate.split('-').map(Number);
      const next = toYmd(new Date(y!, m! - 1 + direction, 1));
      setAnchorDate(next);
      setSelectedMobileDate(next);
    }
  };

  const openSlotModal = (dateStr: string, startStr = '10:00') => {
    setModalMultiDates(undefined);
    setModalDate(dateStr);
    setModalStartTime(startStr);
    setCreateOpen(true);
  };

  const openMultiDateModal = () => {
    if (multiSelectedDates.length === 0) return;
    const sorted = [...multiSelectedDates].sort();
    setModalDate(sorted[0]!);
    setModalStartTime('10:00');
    setModalMultiDates(sorted);
    setCreateOpen(true);
  };

  const toggleGridDate = (ymd: string) => {
    setMultiSelectedDates((prev) =>
      prev.includes(ymd) ? prev.filter((d) => d !== ymd) : [...prev, ymd].sort(),
    );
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

  const selectedMobileEvents = useMemo(
    () => byDate.get(selectedMobileDate) ?? [],
    [byDate, selectedMobileDate],
  );

  const headerLabel = useMemo(() => {
    const [y, m, d] = anchorDate.split('-').map(Number);
    const dt = new Date(y!, m! - 1, d!);
    if (viewMode === 'month') {
      return dt.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
    }
    if (viewMode === 'day') {
      return dt.toLocaleDateString('en-IN', {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    }
    return `${dateRange.start} to ${dateRange.end}`;
  }, [anchorDate, viewMode, dateRange]);

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Doctor Calendar</h1>
          <p className="mt-0.5 text-xs text-slate-500 sm:mt-1 sm:text-sm">
            Schedule single or multiple dates across Month, Week, Day, and List (Asia/Kolkata).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/appointments"
            className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 sm:flex-initial sm:text-sm"
          >
            <List className="h-4 w-4" />
            All Appointments
          </Link>
          {canCreate ? (
            <button
              type="button"
              onClick={() => openSlotModal(selectedMobileDate || anchorDate)}
              className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-teal-700 sm:flex-initial sm:text-sm"
            >
              <Plus className="h-4 w-4" />
              Schedule Visit
            </button>
          ) : null}
        </div>
      </div>

      {/* Responsive iPhone 15 & Desktop Calendar Controls */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-3 sm:p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
          <div className="grid grid-cols-4 rounded-xl border border-slate-200 bg-slate-50 p-1 sm:inline-flex">
            {(['month', 'week', 'day', 'list'] as ViewMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => {
                  setViewMode(mode);
                  if (mode !== 'month') setMultiSelectMode(false);
                }}
                className={`min-h-[36px] rounded-lg px-2.5 py-1.5 text-xs font-semibold capitalize transition sm:px-3 ${
                  viewMode === mode
                    ? 'bg-white text-teal-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2 sm:justify-start">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => shiftPeriod(-1)}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                aria-label="Previous period"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setAnchorDate(todayYmd);
                  setSelectedMobileDate(todayYmd);
                }}
                className="min-h-[36px] rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => shiftPeriod(1)}
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
                aria-label="Next period"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <span className="truncate text-xs font-bold text-slate-800 sm:ml-1 sm:text-sm">
              {headerLabel}
            </span>
          </div>

          {viewMode === 'month' && canCreate ? (
            <button
              type="button"
              onClick={() => {
                setMultiSelectMode((prev) => !prev);
                if (multiSelectMode) setMultiSelectedDates([]);
              }}
              className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                multiSelectMode
                  ? 'border-teal-600 bg-teal-50 text-teal-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <CalendarCheck2 className="h-3.5 w-3.5" />
              {multiSelectMode ? 'Multi-Select On' : 'Multi-Select Dates'}
            </button>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-auto">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Patient / code / phone..."
              className="min-h-[38px] w-full rounded-xl border border-slate-200 py-1.5 pr-2.5 pl-8 text-xs focus:border-teal-500 focus:outline-none sm:w-44"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as AppointmentStatus | '')}
            className="min-h-[38px] flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 sm:flex-initial"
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
              className="min-h-[38px] flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 sm:flex-initial"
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

      {/* Multi-Date Floating / Inline Action Bar */}
      {multiSelectMode ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-teal-200 bg-teal-50/80 px-4 py-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-teal-900">
              {multiSelectedDates.length === 0
                ? 'Tap dates on the calendar below to select multiple days'
                : `${multiSelectedDates.length} date(s) selected:`}
            </span>
            {multiSelectedDates.slice(0, 6).map((d) => (
              <span
                key={d}
                className="inline-flex items-center gap-1 rounded-md bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-teal-800 ring-1 ring-teal-200"
              >
                {d}
                <button
                  type="button"
                  onClick={() => toggleGridDate(d)}
                  aria-label={`Remove ${d}`}
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
            {multiSelectedDates.length > 6 ? (
              <span className="font-semibold text-teal-700">
                +{multiSelectedDates.length - 6} more
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            {multiSelectedDates.length > 0 ? (
              <>
                <button
                  type="button"
                  onClick={() => setMultiSelectedDates([])}
                  className="min-h-[34px] rounded-lg border border-teal-200 bg-white px-3 py-1 font-semibold text-teal-800"
                >
                  Clear
                </button>
                <button
                  type="button"
                  onClick={openMultiDateModal}
                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-1.5 font-semibold text-white hover:bg-teal-700"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Schedule {multiSelectedDates.length} Dates
                </button>
              </>
            ) : null}
          </div>
        </div>
      ) : null}

      {loading ? (
        <LoadingState label="Loading calendar..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadData} />
      ) : viewMode === 'month' ? (
        <>
          {/* iPhone 15 & Compact Mobile Month View (< md): zero horizontal scroll */}
          <div className="space-y-4 md:hidden">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white p-2 shadow-xs">
              <div className="grid grid-cols-7 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                  <div key={d} className="py-1.5">
                    {d.slice(0, 1)}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {monthGrid.cells.map((ymd) => {
                  const [, m, dayNum] = ymd.split('-').map(Number);
                  const inMonth = m! - 1 === monthGrid.monthIndex;
                  const dayEvts = byDate.get(ymd) ?? [];
                  const isToday = ymd === todayYmd;
                  const isFocused = ymd === selectedMobileDate;
                  const isMultiPicked = multiSelectedDates.includes(ymd);

                  return (
                    <button
                      key={ymd}
                      type="button"
                      onClick={() => {
                        setSelectedMobileDate(ymd);
                        if (multiSelectMode) {
                          toggleGridDate(ymd);
                        }
                      }}
                      className={`flex min-h-[48px] flex-col items-center justify-between rounded-xl p-1.5 transition ${
                        isMultiPicked
                          ? 'bg-teal-600 text-white ring-2 ring-teal-300'
                          : isFocused
                            ? 'bg-teal-50 text-teal-900 ring-2 ring-teal-500'
                            : isToday
                              ? 'bg-sky-50 text-sky-900 ring-1 ring-sky-300'
                              : inMonth
                                ? 'bg-white text-slate-800 hover:bg-slate-50'
                                : 'bg-slate-50/40 text-slate-300'
                      }`}
                    >
                      <span className="text-xs font-bold">{dayNum}</span>
                      {dayEvts.length > 0 ? (
                        <div className="flex items-center gap-0.5">
                          {dayEvts.slice(0, 3).map((evt) => (
                            <span
                              key={evt.id}
                              className={`h-1.5 w-1.5 rounded-full ${
                                isMultiPicked ? 'bg-white' : dotColorClass(evt.status)
                              }`}
                            />
                          ))}
                        </div>
                      ) : (
                        <span className="h-1.5" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Selected Day Agenda Card for iPhone 15 */}
            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="mb-3 flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    {new Date(`${selectedMobileDate}T00:00:00`).toLocaleDateString('en-IN', {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                    })}
                  </h2>
                  <p className="text-xs text-slate-500">
                    {selectedMobileEvents.length} appointment(s)
                  </p>
                </div>
                {canCreate ? (
                  <button
                    type="button"
                    onClick={() => openSlotModal(selectedMobileDate)}
                    className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Visit
                  </button>
                ) : null}
              </div>

              {selectedMobileEvents.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400">
                  No appointments scheduled on this date.
                </p>
              ) : (
                <div className="space-y-2">
                  {selectedMobileEvents.map((evt) => (
                    <button
                      key={evt.id}
                      type="button"
                      onClick={() => navigate(`/appointments/${evt.id}`)}
                      className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left hover:border-teal-300"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-bold text-teal-700">
                          {evt.startTime.slice(0, 5)}–{evt.endTime.slice(0, 5)}
                        </div>
                        <div className="mt-0.5 truncate text-sm font-semibold text-slate-900">
                          {evt.patientName}
                        </div>
                        <div className="truncate text-xs text-slate-500">
                          {evt.appointmentCode}
                          {evt.reason ? ` · ${evt.reason}` : ''}
                        </div>
                      </div>
                      <StatusBadge variant={statusVariant(evt.status)}>{evt.status}</StatusBadge>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Desktop & Tablet Month Grid (md+) */}
          <div className="hidden overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs md:block">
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
                const isMultiPicked = multiSelectedDates.includes(ymd);

                return (
                  <div
                    key={ymd}
                    onClick={() => {
                      if (multiSelectMode) toggleGridDate(ymd);
                    }}
                    className={`min-h-28 p-2 transition ${
                      multiSelectMode ? 'cursor-pointer' : ''
                    } ${
                      isMultiPicked
                        ? 'bg-teal-50/70 ring-2 ring-inset ring-teal-500'
                        : inMonth
                          ? 'bg-white'
                          : 'bg-slate-50/70 text-slate-400'
                    }`}
                  >
                    <div className="mb-1.5 flex items-center justify-between">
                      <span
                        className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                          isMultiPicked
                            ? 'bg-teal-600 text-white'
                            : isToday
                              ? 'bg-sky-600 text-white'
                              : ''
                        }`}
                      >
                        {dayNum}
                      </span>
                      {canCreate && !multiSelectMode ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openSlotModal(ymd);
                          }}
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
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/appointments/${evt.id}`);
                          }}
                          className="block w-full truncate rounded-md bg-teal-50 px-1.5 py-1 text-left text-[11px] font-medium text-teal-900 hover:bg-teal-100"
                        >
                          {evt.startTime.slice(0, 5)} {evt.patientName} · {evt.status}
                        </button>
                      ))}
                      {dayEvts.length > 3 ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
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
        </>
      ) : viewMode === 'week' ? (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-7">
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
                className={`flex flex-col rounded-2xl border p-3 lg:min-h-64 ${
                  isToday ? 'border-teal-300 bg-teal-50/20' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="mb-2.5 flex items-center justify-between border-b border-slate-100 pb-2">
                  <span className={`text-xs font-bold ${isToday ? 'text-teal-700' : 'text-slate-700'}`}>
                    {label}
                  </span>
                  {canCreate ? (
                    <button
                      type="button"
                      onClick={() => openSlotModal(ymd)}
                      className="flex h-7 w-7 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-teal-700"
                      aria-label={`Add visit on ${ymd}`}
                    >
                      <Plus className="h-4 w-4" />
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
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs sm:p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-800">
              Day Schedule ({events.length} visits)
            </h2>
            {canCreate ? (
              <span className="text-xs text-slate-400">Tap an open slot to schedule</span>
            ) : null}
          </div>
          <div className="divide-y divide-slate-100">
            {DAY_SLOTS.map((slot) => {
              const slotEvts = events.filter((e) => e.startTime.slice(0, 5) === slot);
              return (
                <div key={slot} className="flex items-start gap-2.5 py-2.5 sm:gap-4">
                  <div className="w-12 shrink-0 pt-1.5 font-mono text-xs font-semibold text-slate-500 sm:w-16">
                    {slot}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    {slotEvts.length > 0 ? (
                      slotEvts.map((evt) => (
                        <button
                          key={evt.id}
                          type="button"
                          onClick={() => navigate(`/appointments/${evt.id}`)}
                          className="flex w-full flex-col items-start justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/50 px-3.5 py-2.5 text-left hover:bg-teal-50 sm:flex-row sm:items-center"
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
                        className="min-h-[38px] w-full rounded-xl border border-dashed border-slate-200 px-3 py-1.5 text-left text-xs text-slate-400 hover:border-teal-300 hover:bg-teal-50/30 hover:text-teal-700"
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
                  <th className="px-4 py-3 sm:px-5 sm:py-3.5">Code</th>
                  <th className="px-4 py-3 sm:px-5 sm:py-3.5">Date &amp; Time</th>
                  <th className="px-4 py-3 sm:px-5 sm:py-3.5">Patient</th>
                  {canViewAll ? <th className="px-4 py-3 sm:px-5 sm:py-3.5">Doctor</th> : null}
                  <th className="px-4 py-3 sm:px-5 sm:py-3.5">Reason</th>
                  <th className="px-4 py-3 sm:px-5 sm:py-3.5">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {events.map((evt) => (
                  <tr
                    key={evt.id}
                    onClick={() => navigate(`/appointments/${evt.id}`)}
                    className="cursor-pointer hover:bg-slate-50/60"
                  >
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700 sm:px-5 sm:py-3.5">
                      {evt.appointmentCode}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 sm:px-5 sm:py-3.5">
                      <div className="font-semibold text-slate-900">{evt.appointmentDate}</div>
                      <div className="font-mono text-xs text-slate-500">
                        {evt.startTime.slice(0, 5)}–{evt.endTime.slice(0, 5)}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900 sm:px-5 sm:py-3.5">
                      {evt.patientName}
                    </td>
                    {canViewAll ? (
                      <td className="px-4 py-3 text-xs text-slate-600 sm:px-5 sm:py-3.5">
                        {evt.doctorName}
                      </td>
                    ) : null}
                    <td className="px-4 py-3 text-xs text-slate-600 sm:px-5 sm:py-3.5">
                      {evt.reason || '—'}
                    </td>
                    <td className="px-4 py-3 sm:px-5 sm:py-3.5">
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
        initialSelectedDates={modalMultiDates}
        doctors={doctors}
        onClose={() => {
          setCreateOpen(false);
          setModalMultiDates(undefined);
        }}
        onSaved={() => {
          setMultiSelectMode(false);
          setMultiSelectedDates([]);
          void loadData();
        }}
      />
    </div>
  );
}
