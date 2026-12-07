import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  Clock,
  Edit2,
  FileText,
  Receipt,
  Stethoscope,
  User,
  UserCheck,
  UserX,
  XCircle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { EmptyState } from '../../shared/components/EmptyState';
import { ErrorState } from '../../shared/components/ErrorState';
import { LoadingState } from '../../shared/components/LoadingState';
import { Modal } from '../../shared/components/Modal';
import { StatusBadge } from '../../shared/components/StatusBadge';
import type {
  AppointmentRecord,
  AuditLogRecord,
  UserRecord,
  VisitRecord,
} from '../../shared/types/api';
import { formatDateTimeIST, getApiErrorMessage } from '../../shared/utils/date';
import { hasAnyPermission, hasPermission, useAuthStore } from '../auth/auth.store';
import { listAssignableDoctorsApi } from '../patients/patients.api';
import { getVisitDetailApi, updateVisitSummaryApi } from '../visits/visits.api';
import { AppointmentFormModal } from './AppointmentFormModal';
import {
  assignAppointmentDoctorApi,
  cancelAppointmentApi,
  completeAppointmentApi,
  getAppointmentDetailApi,
  getAppointmentHistoryApi,
  markNoShowAppointmentApi,
  updateAppointmentApi,
} from './calendar.api';

function statusVariant(status: AppointmentRecord['status']) {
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

export function AppointmentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuthStore();

  const canUpdate = hasAnyPermission(user, ['appointments.update', 'calendar.update']);
  const canReschedule = hasAnyPermission(user, ['appointments.reschedule', 'calendar.update']);
  const canCancel = hasAnyPermission(user, ['appointments.cancel', 'calendar.delete']);
  const canComplete = hasAnyPermission(user, [
    'appointments.complete',
    'visits.complete',
    'calendar.update',
  ]);
  const canUpdateVisitSummary = hasPermission(user, 'visits.update_summary');
  const canViewVisits = hasPermission(user, 'visits.view');
  const canNoShow = hasAnyPermission(user, ['appointments.mark_no_show', 'calendar.update']);
  const canAssign = hasPermission(user, 'appointments.assign_doctor');
  const canViewAudit = hasAnyPermission(user, ['appointments.view_audit', 'audit.view']);
  const canInvoice = hasPermission(user, 'invoices.create');
  const canViewInvoices = hasPermission(user, 'invoices.view');
  const canFetchDoctors = hasPermission(user, 'users.view');

  const [appt, setAppt] = useState<AppointmentRecord | null>(null);
  const [visit, setVisit] = useState<VisitRecord | null>(null);
  const [doctors, setDoctors] = useState<UserRecord[]>([]);
  const [history, setHistory] = useState<AuditLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formMode, setFormMode] = useState<'edit' | 'reschedule' | null>(null);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [completeSummary, setCompleteSummary] = useState('');
  const [editSummaryOpen, setEditSummaryOpen] = useState(false);
  const [visitSummaryDraft, setVisitSummaryDraft] = useState('');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancellationReason, setCancellationReason] = useState('');
  const [assignOpen, setAssignOpen] = useState(false);
  const [targetDoctorId, setTargetDoctorId] = useState('');
  const [busy, setBusy] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [detail, docs, hist] = await Promise.all([
        getAppointmentDetailApi(id),
        canFetchDoctors ? listAssignableDoctorsApi().catch(() => []) : Promise.resolve([]),
        canViewAudit
          ? getAppointmentHistoryApi(id, 1, 20)
              .then((r) => r.data)
              .catch(() => [])
          : Promise.resolve([]),
      ]);
      setAppt(detail);
      setDoctors(docs);
      setHistory(hist);
      setTargetDoctorId(detail.doctorId);

      if (detail.visitId && canViewVisits) {
        const visitDetail = await getVisitDetailApi(detail.visitId).catch(() => null);
        setVisit(visitDetail);
        setVisitSummaryDraft(visitDetail?.summary ?? '');
      } else {
        setVisit(null);
      }
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load appointment detail.'));
    } finally {
      setLoading(false);
    }
  }, [id, canFetchDoctors, canViewAudit, canViewVisits]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  if (loading) return <LoadingState label="Loading appointment..." />;
  if (error) return <ErrorState message={error} onRetry={loadDetail} />;
  if (!appt) return null;

  const isActiveState = appt.status === 'SCHEDULED' || appt.status === 'CONFIRMED';

  const handleConfirmVisit = async () => {
    setBusy(true);
    try {
      await updateAppointmentApi(appt.id, { status: 'CONFIRMED' });
      toast.success('Appointment confirmed.');
      await loadDetail();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to confirm appointment.'));
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteSubmit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await completeAppointmentApi(
        appt.id,
        canUpdateVisitSummary ? completeSummary.trim() || null : undefined,
      );
      toast.success('Visit completed and recorded.');
      setCompleteOpen(false);
      setCompleteSummary('');
      await loadDetail();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to complete appointment.'));
    } finally {
      setBusy(false);
    }
  };

  const handleSaveVisitSummary = async () => {
    if (!visit || busy) return;
    setBusy(true);
    try {
      await updateVisitSummaryApi(visit.id, visitSummaryDraft.trim() || null);
      toast.success('Visit summary updated.');
      setEditSummaryOpen(false);
      await loadDetail();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to update visit summary.'));
    } finally {
      setBusy(false);
    }
  };

  const handleNoShow = async () => {
    setBusy(true);
    try {
      await markNoShowAppointmentApi(appt.id);
      toast.success('Appointment marked no-show.');
      await loadDetail();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to mark no-show.'));
    } finally {
      setBusy(false);
    }
  };

  const handleCancelSubmit = async () => {
    setBusy(true);
    try {
      await cancelAppointmentApi(appt.id, cancellationReason.trim() || null);
      toast.success('Appointment cancelled.');
      setCancelOpen(false);
      setCancellationReason('');
      await loadDetail();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to cancel appointment.'));
    } finally {
      setBusy(false);
    }
  };

  const handleReassignDoctor = async () => {
    if (!targetDoctorId) return;
    setBusy(true);
    try {
      await assignAppointmentDoctorApi(appt.id, targetDoctorId);
      toast.success('Appointment doctor reassigned.');
      setAssignOpen(false);
      await loadDetail();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to reassign doctor.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Link
            to="/calendar"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            aria-label="Back to calendar"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold text-slate-900">{appt.appointmentCode}</h1>
              <StatusBadge variant={statusVariant(appt.status)}>{appt.status}</StatusBadge>
            </div>
            <p className="mt-0.5 text-sm text-slate-500">
              {appt.appointmentDate} · {appt.startTime.slice(0, 5)}–{appt.endTime.slice(0, 5)} (Asia/Kolkata)
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {appt.status === 'SCHEDULED' && canUpdate ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleConfirmVisit}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-2 text-xs font-semibold text-sky-800 hover:bg-sky-100"
            >
              <CheckCircle2 className="h-4 w-4" />
              Confirm
            </button>
          ) : null}

          {isActiveState && canComplete ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setCompleteOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <CheckCircle2 className="h-4 w-4" />
              Complete Visit
            </button>
          ) : null}

          {isActiveState && canNoShow ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleNoShow}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <UserX className="h-4 w-4" />
              No-Show
            </button>
          ) : null}

          {isActiveState && canReschedule ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setFormMode('reschedule')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <CalendarClock className="h-4 w-4" />
              Reschedule
            </button>
          ) : null}

          {canUpdate ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setFormMode('edit')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Edit2 className="h-4 w-4" />
              Edit Notes
            </button>
          ) : null}

          {canAssign ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setAssignOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <UserCheck className="h-4 w-4" />
              Reassign Doctor
            </button>
          ) : null}

          {isActiveState && canCancel ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => setCancelOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              <XCircle className="h-4 w-4" />
              Cancel
            </button>
          ) : null}

          {appt.status === 'COMPLETED' && appt.invoiceId && canViewInvoices ? (
            <button
              type="button"
              onClick={() => navigate(`/invoices/${appt.invoiceId}`)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-700"
            >
              <Receipt className="h-4 w-4" />
              View Invoice ({appt.invoiceNumber})
            </button>
          ) : appt.status === 'COMPLETED' && canInvoice ? (
            <button
              type="button"
              onClick={() =>
                navigate(
                  appt.visitId
                    ? `/invoices/new?visitId=${appt.visitId}`
                    : `/invoices/new?appointmentId=${appt.id}`,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-700"
            >
              <Receipt className="h-4 w-4" />
              Create Invoice
            </button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-900">
              <User className="h-4 w-4 text-teal-600" />
              Patient &amp; Doctor
            </div>
            <dl className="space-y-3 text-sm">
              <div>
                <dt className="text-xs text-slate-500">Patient</dt>
                <dd className="mt-0.5">
                  <Link
                    to={`/patients/${appt.patientId}`}
                    className="font-semibold text-teal-700 hover:underline"
                  >
                    {appt.patientName} ({appt.patientCode})
                  </Link>
                  {appt.patientPhone ? (
                    <div className="font-mono text-xs text-slate-500">{appt.patientPhone}</div>
                  ) : null}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">Assigned Doctor</dt>
                <dd className="mt-0.5 flex items-center gap-1.5 font-medium text-slate-800">
                  <Stethoscope className="h-3.5 w-3.5 text-teal-600" />
                  <span>{appt.doctorName}</span>
                  {appt.doctorCode ? (
                    <span className="font-mono text-xs text-slate-400">({appt.doctorCode})</span>
                  ) : null}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Clock className="h-4 w-4 text-teal-600" />
              Schedule &amp; Metadata
            </div>
            <dl className="space-y-2.5 text-xs">
              <div className="flex justify-between">
                <dt className="text-slate-500">Created (IST)</dt>
                <dd className="text-slate-700">{formatDateTimeIST(appt.createdAt)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Created By</dt>
                <dd className="text-slate-700">{appt.createdByName || 'System'}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Updated (IST)</dt>
                <dd className="text-slate-700">{formatDateTimeIST(appt.updatedAt)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-500">Updated By</dt>
                <dd className="text-slate-700">{appt.updatedByName || 'System'}</dd>
              </div>
              {appt.status === 'CANCELLED' ? (
                <>
                  <div className="flex justify-between border-t border-slate-100 pt-2">
                    <dt className="text-rose-600">Cancelled (IST)</dt>
                    <dd className="text-rose-700">{formatDateTimeIST(appt.cancelledAt)}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-rose-600">Cancelled By</dt>
                    <dd className="text-rose-700">{appt.cancelledByName || 'System'}</dd>
                  </div>
                  {appt.cancellationReason ? (
                    <div className="rounded-lg bg-rose-50 p-2.5 text-rose-800">
                      <strong>Reason:</strong> {appt.cancellationReason}
                    </div>
                  ) : null}
                </>
              ) : null}
            </dl>
          </div>
        </div>

        <div className="space-y-6 lg:col-span-2">
          {appt.status === 'COMPLETED' ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-6 shadow-xs">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-emerald-700" />
                  <h2 className="text-lg font-semibold text-slate-900">
                    Completed Visit {appt.visitCode ? `(${appt.visitCode})` : ''}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  {visit && canUpdateVisitSummary ? (
                    <button
                      type="button"
                      onClick={() => {
                        setVisitSummaryDraft(visit.summary ?? '');
                        setEditSummaryOpen(true);
                      }}
                      className="rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
                    >
                      Edit Visit Summary
                    </button>
                  ) : null}
                  {appt.invoiceId && canViewInvoices ? (
                    <Link
                      to={`/invoices/${appt.invoiceId}`}
                      className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
                    >
                      Invoice {appt.invoiceNumber}
                    </Link>
                  ) : canInvoice ? (
                    <Link
                      to={
                        appt.visitId
                          ? `/invoices/new?visitId=${appt.visitId}`
                          : `/invoices/new?appointmentId=${appt.id}`
                      }
                      className="rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
                    >
                      Create Invoice
                    </Link>
                  ) : null}
                </div>
              </div>
              {visit ? (
                <div className="space-y-2 text-xs text-slate-700">
                  <div>
                    <span className="font-semibold text-slate-600">Visited At (IST):</span>{' '}
                    {formatDateTimeIST(visit.visitedAt)}
                  </div>
                  {canUpdateVisitSummary ? (
                    <div className="rounded-xl border border-emerald-100 bg-white p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                        Visit Outcome Summary
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">
                        {visit.summary || 'No visit outcome summary recorded.'}
                      </p>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="mb-4 text-lg font-semibold text-slate-900">Visit Details</h2>
            <div className="space-y-4 text-sm">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Reason for Visit
                </p>
                <p className="mt-1 text-slate-800">{appt.reason || 'No reason specified.'}</p>
              </div>
              <div className="rounded-xl border border-slate-100 bg-slate-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Notes
                </p>
                <p className="mt-1 whitespace-pre-wrap text-slate-700">
                  {appt.notes || 'No appointment notes recorded.'}
                </p>
              </div>
            </div>
          </div>

          {canViewAudit ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileText className="h-5 w-5 text-indigo-600" />
                  <h2 className="text-lg font-semibold text-slate-900">
                    Appointment Audit History
                  </h2>
                </div>
                <StatusBadge variant="slate">Append-Only</StatusBadge>
              </div>

              {history.length === 0 ? (
                <EmptyState
                  title="No history entries yet"
                  description="Schedule changes, status transitions, and cancellations are recorded here."
                />
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {history.map((log) => (
                    <div key={log.id} className="py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <StatusBadge variant="sky">{log.action}</StatusBadge>
                          <span className="font-semibold text-slate-800">
                            {log.actor_name || 'System'}
                          </span>
                        </div>
                        <span className="text-slate-500">{formatDateTimeIST(log.created_at)}</span>
                      </div>
                      {log.new_values ? (
                        <pre className="mt-2 overflow-x-auto rounded-lg bg-slate-50 p-2 text-[11px] text-slate-600">
                          {JSON.stringify({ old: log.old_values, new: log.new_values }, null, 2)}
                        </pre>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </div>
      </div>

      {formMode ? (
        <AppointmentFormModal
          open
          mode={formMode}
          appointment={appt}
          defaultDate={appt.appointmentDate}
          defaultStartTime={appt.startTime.slice(0, 5)}
          doctors={doctors}
          onClose={() => setFormMode(null)}
          onSaved={() => void loadDetail()}
        />
      ) : null}

      <Modal
        open={completeOpen}
        onClose={() => setCompleteOpen(false)}
        title="Confirm Visit Completion"
        subtitle={`Mark ${appt.appointmentCode} for ${appt.patientName} (${appt.patientCode}) as completed and create the visit record.`}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
            <div>
              <strong>Patient:</strong> {appt.patientName} ({appt.patientCode})
            </div>
            <div className="mt-1">
              <strong>Doctor:</strong> {appt.doctorName}
            </div>
            <div className="mt-1">
              <strong>Schedule:</strong> {appt.appointmentDate} · {appt.startTime.slice(0, 5)}–
              {appt.endTime.slice(0, 5)}
            </div>
          </div>

          {canUpdateVisitSummary ? (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Basic Visit Outcome Summary (optional)
              </label>
              <textarea
                rows={3}
                value={completeSummary}
                onChange={(e) => setCompleteSummary(e.target.value)}
                placeholder="Brief visit outcome or follow-up note..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>
          ) : null}

          <div className="flex justify-end gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => setCompleteOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleCompleteSubmit}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
            >
              {busy ? 'Completing...' : 'Confirm Complete Visit'}
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={editSummaryOpen}
        onClose={() => setEditSummaryOpen(false)}
        title="Update Visit Summary"
        subtitle={visit ? `Visit ${visit.visitCode}` : ''}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <textarea
            rows={4}
            value={visitSummaryDraft}
            onChange={(e) => setVisitSummaryDraft(e.target.value)}
            placeholder="Basic visit outcome summary..."
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
          />
          <div className="flex justify-end gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => setEditSummaryOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleSaveVisitSummary}
              className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
            >
              {busy ? 'Saving...' : 'Save Summary'}
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="Cancel Appointment"
        subtitle={`Cancelling ${appt.appointmentCode} frees the time slot while preserving history.`}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Cancellation Reason (optional)
            </label>
            <textarea
              rows={3}
              value={cancellationReason}
              onChange={(e) => setCancellationReason(e.target.value)}
              placeholder="e.g. Patient requested reschedule"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => setCancelOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Keep Visit
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleCancelSubmit}
              className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
            >
              {busy ? 'Cancelling...' : 'Confirm Cancellation'}
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title="Reassign Appointment Doctor"
        subtitle={`Reassign ${appt.appointmentCode} to another active doctor (checks slot conflicts).`}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <select
            value={targetDoctorId}
            onChange={(e) => setTargetDoctorId(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
          >
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.fullName}
                {d.doctorProfile?.doctorCode ? ` (${d.doctorProfile.doctorCode})` : ''}
              </option>
            ))}
          </select>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setAssignOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy || !targetDoctorId}
              onClick={handleReassignDoctor}
              className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
            >
              {busy ? 'Reassigning...' : 'Confirm'}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
