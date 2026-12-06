import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Receipt } from 'lucide-react';
import toast from 'react-hot-toast';
import { Modal } from '../../shared/components/Modal';
import type {
  AppointmentRecord,
  AppointmentStatus,
  PatientRecord,
} from '../../shared/types/api';
import { getApiErrorMessage } from '../../shared/utils/date';
import { hasPermission, useAuthStore } from '../auth/auth.store';
import {
  cancelAppointmentApi,
  createAppointmentApi,
  updateAppointmentApi,
} from './calendar.api';

interface AppointmentFormModalProps {
  open: boolean;
  appointment: AppointmentRecord | null;
  defaultDate: string;
  patients: PatientRecord[];
  onClose: () => void;
  onSaved: () => void;
}

export function AppointmentFormModal({
  open,
  appointment,
  defaultDate,
  patients,
  onClose,
  onSaved,
}: AppointmentFormModalProps) {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const canUpdate = hasPermission(user, 'calendar.update');
  const canDelete = hasPermission(user, 'calendar.delete');
  const canInvoice = hasPermission(user, 'invoices.create');

  const [patientId, setPatientId] = useState('');
  const [appointmentDate, setAppointmentDate] = useState(defaultDate);
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('10:30');
  const [status, setStatus] = useState<AppointmentStatus>('SCHEDULED');
  const [reason, setReason] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (appointment) {
      setPatientId(appointment.patientId);
      setAppointmentDate(appointment.appointmentDate);
      setStartTime(appointment.startTime.slice(0, 5));
      setEndTime(appointment.endTime.slice(0, 5));
      setStatus(appointment.status);
      setReason(appointment.reason ?? '');
      setNotes(appointment.notes ?? '');
    } else {
      setPatientId(patients[0]?.id ?? '');
      setAppointmentDate(defaultDate);
      setStartTime('10:00');
      setEndTime('10:30');
      setStatus('SCHEDULED');
      setReason('');
      setNotes('');
    }
  }, [open, appointment, defaultDate, patients]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (endTime <= startTime) {
      toast.error('End time must be later than start time.');
      return;
    }

    setSaving(true);
    try {
      if (appointment) {
        await updateAppointmentApi(appointment.id, {
          appointmentDate,
          startTime,
          endTime,
          status,
          reason: reason.trim() || null,
          notes: notes.trim() || null,
        });
        toast.success('Appointment updated.');
      } else {
        await createAppointmentApi({
          patientId,
          appointmentDate,
          startTime,
          endTime,
          status: status === 'CONFIRMED' ? 'CONFIRMED' : 'SCHEDULED',
          reason: reason.trim() || null,
          notes: notes.trim() || null,
        });
        toast.success('Appointment scheduled.');
      }
      onSaved();
      onClose();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to save appointment.'));
    } finally {
      setSaving(false);
    }
  };

  const handleQuickCancel = async () => {
    if (!appointment) return;
    setSaving(true);
    try {
      await cancelAppointmentApi(appointment.id);
      toast.success('Appointment cancelled.');
      onSaved();
      onClose();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to cancel appointment.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={appointment ? 'Manage Appointment' : 'Schedule Appointment'}
      subtitle={
        appointment
          ? `${appointment.patientName} (${appointment.patientCode}) · Dr. ${appointment.doctorName}`
          : 'Select an assigned patient, date, and non-overlapping time slot.'
      }
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {!appointment ? (
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Patient *</label>
            <select
              required
              value={patientId}
              onChange={(e) => setPatientId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            >
              {patients.length === 0 ? (
                <option value="">No patients available — register a patient first</option>
              ) : null}
              {patients.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.fullName} ({p.patientCode}) — {p.primaryDoctorName}
                </option>
              ))}
            </select>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Date *</label>
            <input
              type="date"
              required
              value={appointmentDate}
              onChange={(e) => setAppointmentDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Start *</label>
            <input
              type="time"
              required
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">End *</label>
            <input
              type="time"
              required
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">Status</label>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as AppointmentStatus)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
          >
            <option value="SCHEDULED">SCHEDULED</option>
            <option value="CONFIRMED">CONFIRMED</option>
            {appointment ? (
              <>
                <option value="COMPLETED">COMPLETED</option>
                <option value="CANCELLED">CANCELLED</option>
                <option value="NO_SHOW">NO_SHOW</option>
              </>
            ) : null}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">
            Visit Reason
          </label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Follow-up consultation, blood pressure check"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">
            Clinical Notes
          </label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
          <div className="flex items-center gap-2">
            {appointment && canDelete && appointment.status !== 'CANCELLED' ? (
              <button
                type="button"
                disabled={saving}
                onClick={handleQuickCancel}
                className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                Cancel Visit
              </button>
            ) : null}
            {appointment && canInvoice && appointment.status !== 'CANCELLED' ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate(`/invoices?appointmentId=${appointment.id}`);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100"
              >
                <Receipt className="h-3.5 w-3.5" />
                Generate Invoice
              </button>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700"
            >
              Close
            </button>
            {!appointment || canUpdate ? (
              <button
                type="submit"
                disabled={saving || (!appointment && patients.length === 0)}
                className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
              >
                {saving ? 'Saving...' : appointment ? 'Save Changes' : 'Schedule'}
              </button>
            ) : null}
          </div>
        </div>
      </form>
    </Modal>
  );
}
