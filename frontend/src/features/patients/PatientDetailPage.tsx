import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Archive,
  ArrowLeft,
  CalendarDays,
  Clock,
  Edit2,
  FileText,
  Mail,
  MapPin,
  Phone,
  PhoneCall,
  RotateCcw,
  Stethoscope,
  User,
  UserCheck,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { ConfirmDialog } from '../../shared/components/ConfirmDialog';
import { EmptyState } from '../../shared/components/EmptyState';
import { ErrorState } from '../../shared/components/ErrorState';
import { LoadingState } from '../../shared/components/LoadingState';
import { Modal } from '../../shared/components/Modal';
import { StatusBadge } from '../../shared/components/StatusBadge';
import type { AuditLogRecord, PatientDetailRecord, UserRecord } from '../../shared/types/api';
import { formatDateTimeIST, getApiErrorMessage } from '../../shared/utils/date';
import { hasAnyPermission, hasPermission, useAuthStore } from '../auth/auth.store';
import { PatientFormModal } from './PatientFormModal';
import {
  archivePatientApi,
  assignPatientDoctorApi,
  getPatientDetailApi,
  listAssignableDoctorsApi,
  listPatientAuditLogsApi,
  restorePatientApi,
} from './patients.api';

export function PatientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuthStore();
  const canUpdate = hasPermission(user, 'patients.update');
  const canArchive = hasAnyPermission(user, ['patients.archive', 'patients.delete']);
  const canRestore = hasPermission(user, 'patients.restore');
  const canAssign = hasPermission(user, 'patients.assign');
  const canViewAudit = hasPermission(user, 'patients.view_audit');
  const canFetchDoctors = hasPermission(user, 'users.view');

  const [patient, setPatient] = useState<PatientDetailRecord | null>(null);
  const [doctors, setDoctors] = useState<UserRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editOpen, setEditOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [targetDoctorId, setTargetDoctorId] = useState('');
  const [assigning, setAssigning] = useState(false);

  const [confirmMode, setConfirmMode] = useState<'archive' | 'restore' | null>(null);
  const [lifecycleBusy, setLifecycleBusy] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setError(null);
    try {
      const [detail, docs, audits] = await Promise.all([
        getPatientDetailApi(id),
        canFetchDoctors ? listAssignableDoctorsApi().catch(() => []) : Promise.resolve([]),
        canViewAudit
          ? listPatientAuditLogsApi(id, 1, 20)
              .then((res) => res.data)
              .catch(() => [])
          : Promise.resolve([]),
      ]);
      setPatient(detail);
      setDoctors(docs);
      setAuditLogs(audits);
      setTargetDoctorId(detail.primaryDoctorId);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load patient profile.'));
    } finally {
      setLoading(false);
    }
  }, [id, canFetchDoctors, canViewAudit]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleLifecycleConfirm = async () => {
    if (!patient || !confirmMode) return;
    setLifecycleBusy(true);
    try {
      if (confirmMode === 'archive') {
        await archivePatientApi(patient.id);
        toast.success('Patient archived.');
      } else {
        await restorePatientApi(patient.id);
        toast.success('Patient restored.');
      }
      setConfirmMode(null);
      await loadDetail();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to update patient status.'));
    } finally {
      setLifecycleBusy(false);
    }
  };

  const handleReassignSubmit = async () => {
    if (!patient || !targetDoctorId) return;
    setAssigning(true);
    try {
      await assignPatientDoctorApi(patient.id, targetDoctorId);
      toast.success('Primary doctor updated.');
      setAssignOpen(false);
      await loadDetail();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to reassign primary doctor.'));
    } finally {
      setAssigning(false);
    }
  };

  if (loading) return <LoadingState label="Loading patient profile..." />;
  if (error) return <ErrorState message={error} onRetry={loadDetail} />;
  if (!patient) return null;

  const formattedAddress = [
    patient.addressLine,
    patient.city,
    patient.state,
    patient.postalCode,
    patient.country,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Link
            to="/patients"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            aria-label="Back to patients"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-bold text-slate-900">{patient.fullName}</h1>
              <StatusBadge variant="slate">{patient.patientCode}</StatusBadge>
              <StatusBadge variant={patient.isArchived ? 'rose' : 'emerald'}>
                {patient.isArchived ? 'Archived' : 'Active'}
              </StatusBadge>
            </div>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
              <Stethoscope className="h-3.5 w-3.5 text-teal-600" />
              <span>Primary Doctor:</span>
              <strong className="text-slate-700">{patient.primaryDoctorName}</strong>
              {patient.primaryDoctorCode ? (
                <span className="font-mono text-slate-400">({patient.primaryDoctorCode})</span>
              ) : null}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!patient.isArchived && canUpdate ? (
            <button
              type="button"
              onClick={() => setEditOpen(true)}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Edit2 className="h-4 w-4" />
              Edit
            </button>
          ) : null}

          {canAssign ? (
            <button
              type="button"
              onClick={() => {
                setTargetDoctorId(patient.primaryDoctorId);
                setAssignOpen(true);
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-2 text-sm font-semibold text-sky-800 hover:bg-sky-100"
            >
              <UserCheck className="h-4 w-4" />
              Reassign Doctor
            </button>
          ) : null}

          {!patient.isArchived && canArchive ? (
            <button
              type="button"
              onClick={() => setConfirmMode('archive')}
              className="inline-flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100"
            >
              <Archive className="h-4 w-4" />
              Archive
            </button>
          ) : null}

          {patient.isArchived && canRestore ? (
            <button
              type="button"
              onClick={() => setConfirmMode('restore')}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              <RotateCcw className="h-4 w-4" />
              Restore
            </button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6">
          {/* Basic Information */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-900">
              <User className="h-4 w-4 text-teal-600" />
              Basic Information
            </div>
            <dl className="space-y-2.5 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Patient Code</dt>
                <dd className="font-mono font-semibold text-slate-800">{patient.patientCode}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Gender</dt>
                <dd className="font-medium text-slate-800">{patient.gender || '—'}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Date of Birth</dt>
                <dd className="font-medium text-slate-800">{patient.dateOfBirth || '—'}</dd>
              </div>
            </dl>
          </div>

          {/* Contact & Address */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Phone className="h-4 w-4 text-teal-600" />
              Contact &amp; Address
            </div>
            <dl className="space-y-3 text-sm">
              <div className="flex items-center gap-2.5 text-slate-700">
                <Phone className="h-4 w-4 text-slate-400" />
                <span className="font-mono">{patient.phone || 'No phone recorded'}</span>
              </div>
              <div className="flex items-center gap-2.5 text-slate-700">
                <Mail className="h-4 w-4 text-slate-400" />
                <span>{patient.email || 'No email recorded'}</span>
              </div>
              <div className="flex items-start gap-2.5 text-slate-700">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                <span>{formattedAddress || 'No address recorded'}</span>
              </div>
            </dl>
          </div>

          {/* Additional: Emergency Contact & Notes */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-900">
              <PhoneCall className="h-4 w-4 text-teal-600" />
              Additional Information
            </div>
            <dl className="space-y-2.5 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Emergency Contact</dt>
                <dd className="font-medium text-slate-800">
                  {patient.emergencyContactName || '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Emergency Phone</dt>
                <dd className="font-mono text-slate-800">
                  {patient.emergencyContactPhone || '—'}
                </dd>
              </div>
            </dl>
            <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50 p-3.5 text-xs leading-relaxed text-slate-600">
              <p className="mb-1 font-semibold uppercase tracking-wide text-slate-500">Notes</p>
              <p>{patient.notes || 'No registration notes recorded.'}</p>
            </div>
          </div>

          {/* Record Metadata */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Clock className="h-4 w-4 text-teal-600" />
              Record Metadata
            </div>
            <dl className="space-y-2.5 text-xs">
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Created (IST)</dt>
                <dd className="font-medium text-slate-700">{formatDateTimeIST(patient.createdAt)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Created By</dt>
                <dd className="text-slate-700">{patient.createdByName || 'System'}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Updated (IST)</dt>
                <dd className="font-medium text-slate-700">{formatDateTimeIST(patient.updatedAt)}</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-slate-500">Updated By</dt>
                <dd className="text-slate-700">{patient.updatedByName || 'System'}</dd>
              </div>
              {patient.isArchived ? (
                <>
                  <div className="flex justify-between gap-2 border-t border-slate-100 pt-2">
                    <dt className="text-rose-600">Archived (IST)</dt>
                    <dd className="font-medium text-rose-700">
                      {formatDateTimeIST(patient.deletedAt)}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-rose-600">Archived By</dt>
                    <dd className="text-rose-700">{patient.deletedByName || 'System'}</dd>
                  </div>
                </>
              ) : null}
            </dl>
          </div>
        </div>

        <div className="space-y-6 lg:col-span-2">
          {/* Visit History */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <CalendarDays className="h-5 w-5 text-teal-600" />
                <h2 className="text-lg font-semibold text-slate-900">Visit History</h2>
              </div>
              <StatusBadge variant="slate">{patient.visitHistory.length} visits</StatusBadge>
            </div>

            {patient.visitHistory.length === 0 ? (
              <EmptyState
                title="No visits recorded yet."
                description="Patient appointments and consultation records will appear in this timeline."
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {patient.visitHistory.map((visit) => (
                  <div key={visit.id} className="flex items-start justify-between gap-4 py-3.5 text-sm">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {visit.appointmentDate} · {visit.startTime.slice(0, 5)}–{visit.endTime.slice(0, 5)}
                      </p>
                      <p className="text-xs text-slate-500">
                        Doctor: {visit.doctorName}
                        {visit.reason ? ` · ${visit.reason}` : ''}
                      </p>
                      {visit.notes ? <p className="mt-1 text-xs text-slate-600">{visit.notes}</p> : null}
                    </div>
                    <StatusBadge variant={visit.status === 'COMPLETED' ? 'emerald' : 'sky'}>
                      {visit.status}
                    </StatusBadge>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Patient Audit History (permission-gated: patients.view_audit) */}
          {canViewAudit ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileText className="h-5 w-5 text-indigo-600" />
                  <h2 className="text-lg font-semibold text-slate-900">Patient Audit History</h2>
                </div>
                <StatusBadge variant="slate">Append-Only</StatusBadge>
              </div>

              {auditLogs.length === 0 ? (
                <EmptyState
                  title="No patient audit events yet"
                  description="Registration, updates, assignments, and lifecycle actions are recorded here."
                />
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {auditLogs.map((log) => (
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

      <PatientFormModal
        open={editOpen}
        patient={patient}
        doctors={doctors}
        onClose={() => setEditOpen(false)}
        onSaved={() => void loadDetail()}
      />

      <Modal
        open={assignOpen}
        onClose={() => setAssignOpen(false)}
        title="Reassign Primary Doctor"
        subtitle={`Select the new active primary doctor for ${patient.fullName} (${patient.patientCode}).`}
        maxWidthClass="max-w-md"
      >
        <div className="space-y-4">
          <select
            value={targetDoctorId}
            onChange={(e) => setTargetDoctorId(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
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
              disabled={assigning || !targetDoctorId}
              onClick={handleReassignSubmit}
              className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
            >
              {assigning ? 'Reassigning...' : 'Confirm Assignment'}
            </button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(confirmMode)}
        title={confirmMode === 'archive' ? 'Archive Patient Record' : 'Restore Patient Record'}
        description={
          confirmMode === 'archive'
            ? `Archive "${patient.fullName}" (${patient.patientCode})? It will be hidden from the default active list while preserving history.`
            : `Restore "${patient.fullName}" (${patient.patientCode}) to active status?`
        }
        confirmLabel={confirmMode === 'archive' ? 'Archive' : 'Restore'}
        tone={confirmMode === 'archive' ? 'danger' : 'primary'}
        loading={lifecycleBusy}
        onConfirm={handleLifecycleConfirm}
        onCancel={() => setConfirmMode(null)}
      />
    </div>
  );
}
