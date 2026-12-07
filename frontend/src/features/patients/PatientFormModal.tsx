import { useEffect, useMemo, useState, type FormEvent } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { Modal } from '../../shared/components/Modal';
import type { ApiErrorPayload, PatientRecord, UserRecord } from '../../shared/types/api';
import { getApiErrorMessage } from '../../shared/utils/date';
import { hasAnyPermission, useAuthStore } from '../auth/auth.store';
import { createPatientApi, updatePatientApi } from './patients.api';

interface PatientFormModalProps {
  open: boolean;
  patient: PatientRecord | null;
  doctors: UserRecord[];
  onClose: () => void;
  onSaved: (saved: PatientRecord) => void;
}

interface FormState {
  fullName: string;
  dateOfBirth: string;
  gender: string;
  phone: string;
  email: string;
  addressLine: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  notes: string;
  primaryDoctorId: string;
}

function buildInitialState(
  patient: PatientRecord | null,
  canAssignOnCreate: boolean,
  doctors: UserRecord[],
  currentUserId: string,
): FormState {
  if (patient) {
    return {
      fullName: patient.fullName,
      dateOfBirth: patient.dateOfBirth ?? '',
      gender: patient.gender ?? '',
      phone: patient.phone ?? '',
      email: patient.email ?? '',
      addressLine: patient.addressLine ?? patient.address ?? '',
      city: patient.city ?? '',
      state: patient.state ?? '',
      postalCode: patient.postalCode ?? '',
      country: patient.country ?? 'India',
      emergencyContactName: patient.emergencyContactName ?? '',
      emergencyContactPhone: patient.emergencyContactPhone ?? '',
      notes: patient.notes ?? '',
      primaryDoctorId: patient.primaryDoctorId,
    };
  }
  return {
    fullName: '',
    dateOfBirth: '',
    gender: '',
    phone: '',
    email: '',
    addressLine: '',
    city: '',
    state: '',
    postalCode: '',
    country: 'India',
    emergencyContactName: '',
    emergencyContactPhone: '',
    notes: '',
    primaryDoctorId: canAssignOnCreate ? doctors[0]?.id ?? currentUserId : currentUserId,
  };
}

export function PatientFormModal({
  open,
  patient,
  doctors,
  onClose,
  onSaved,
}: PatientFormModalProps) {
  const { user } = useAuthStore();
  const canAssignOnCreate = hasAnyPermission(user, ['patients.view_all', 'patients.assign']);

  const [form, setForm] = useState<FormState>(() =>
    buildInitialState(patient, canAssignOnCreate, doctors, user?.id ?? ''),
  );
  const [initialSnapshot, setInitialSnapshot] = useState<FormState>(form);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    const next = buildInitialState(patient, canAssignOnCreate, doctors, user?.id ?? '');
    setForm(next);
    setInitialSnapshot(next);
    setFieldErrors({});
  }, [open, patient, canAssignOnCreate, doctors, user]);

  const isDirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(initialSnapshot),
    [form, initialSnapshot],
  );

  const handleRequestClose = () => {
    if (saving) return;
    if (isDirty && !window.confirm('You have unsaved changes. Discard them?')) {
      return;
    }
    onClose();
  };

  const validateClient = (): Record<string, string> => {
    const errs: Record<string, string> = {};
    if (form.fullName.trim().length < 2) {
      errs.fullName = 'Full name must be at least 2 characters.';
    }
    if (form.phone.trim()) {
      const normalized = form.phone.trim().replace(/[^\d+]/g, '');
      if (!/^\+?\d{7,15}$/.test(normalized)) {
        errs.phone = 'Enter a valid phone number (7–15 digits, optional leading +).';
      }
    }
    if (form.emergencyContactPhone.trim()) {
      const normalized = form.emergencyContactPhone.trim().replace(/[^\d+]/g, '');
      if (!/^\+?\d{7,15}$/.test(normalized)) {
        errs.emergencyContactPhone = 'Enter a valid emergency phone number (7–15 digits).';
      }
    }
    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      errs.email = 'Enter a valid email address.';
    }
    return errs;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const clientErrors = validateClient();
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      return;
    }

    setFieldErrors({});
    setSaving(true);
    try {
      const basePayload = {
        fullName: form.fullName.trim(),
        dateOfBirth: form.dateOfBirth || null,
        gender: form.gender || null,
        phone: form.phone.trim() || null,
        email: form.email.trim() || null,
        addressLine: form.addressLine.trim() || null,
        city: form.city.trim() || null,
        state: form.state.trim() || null,
        postalCode: form.postalCode.trim() || null,
        country: form.country.trim() || 'India',
        emergencyContactName: form.emergencyContactName.trim() || null,
        emergencyContactPhone: form.emergencyContactPhone.trim() || null,
        notes: form.notes.trim() || null,
      };

      const saved = patient
        ? await updatePatientApi(patient.id, basePayload)
        : await createPatientApi({
            ...basePayload,
            ...(canAssignOnCreate && form.primaryDoctorId
              ? { primaryDoctorId: form.primaryDoctorId }
              : {}),
          });

      toast.success(
        patient
          ? `Updated ${saved.fullName} (${saved.patientCode}).`
          : `Registered ${saved.fullName} — Code: ${saved.patientCode}`,
      );
      onSaved(saved);
      onClose();
    } catch (err) {
      if (axios.isAxiosError<ApiErrorPayload>(err) && err.response?.data?.error?.details) {
        const mapped: Record<string, string> = {};
        for (const d of err.response.data.error.details) {
          if (d.path) mapped[d.path] = d.message;
        }
        setFieldErrors(mapped);
      }
      toast.error(getApiErrorMessage(err, 'Failed to save patient record.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleRequestClose}
      title={patient ? 'Edit Patient Record' : 'Register New Patient'}
      subtitle={
        patient
          ? `Patient Code: ${patient.patientCode} (immutable)`
          : 'A unique Patient Code (e.g. PAT-2026-000001) will be generated automatically.'
      }
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-6" noValidate>
        {/* 1. Basic Information */}
        <section className="space-y-3">
          <h3 className="border-b border-slate-100 pb-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
            1. Basic Information
          </h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="patient-full-name" className="mb-1 block text-xs font-semibold text-slate-600">
                Full Name <span className="text-rose-500">*</span>
              </label>
              <input
                id="patient-full-name"
                type="text"
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                placeholder="Patient full name"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
              {fieldErrors.fullName ? (
                <p className="mt-1 text-xs text-rose-600">{fieldErrors.fullName}</p>
              ) : null}
            </div>

            <div>
              <label htmlFor="patient-dob" className="mb-1 block text-xs font-semibold text-slate-600">
                Date of Birth
              </label>
              <input
                id="patient-dob"
                type="date"
                max={new Date().toISOString().slice(0, 10)}
                value={form.dateOfBirth}
                onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
              {fieldErrors.dateOfBirth ? (
                <p className="mt-1 text-xs text-rose-600">{fieldErrors.dateOfBirth}</p>
              ) : null}
            </div>

            <div>
              <label htmlFor="patient-gender" className="mb-1 block text-xs font-semibold text-slate-600">
                Gender
              </label>
              <select
                id="patient-gender"
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              >
                <option value="">Unspecified</option>
                <option value="Female">Female</option>
                <option value="Male">Male</option>
                <option value="Other">Other</option>
                <option value="Prefer not to say">Prefer not to say</option>
              </select>
            </div>
          </div>
        </section>

        {/* 2. Contact Information */}
        <section className="space-y-3">
          <h3 className="border-b border-slate-100 pb-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
            2. Contact Information
          </h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="patient-phone" className="mb-1 block text-xs font-semibold text-slate-600">
                Phone Number
              </label>
              <input
                id="patient-phone"
                type="tel"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="+91 98765 43210"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
              {fieldErrors.phone ? (
                <p className="mt-1 text-xs text-rose-600">{fieldErrors.phone}</p>
              ) : null}
            </div>

            <div>
              <label htmlFor="patient-email" className="mb-1 block text-xs font-semibold text-slate-600">
                Email Address
              </label>
              <input
                id="patient-email"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                placeholder="patient@example.com"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
              {fieldErrors.email ? (
                <p className="mt-1 text-xs text-rose-600">{fieldErrors.email}</p>
              ) : null}
            </div>
          </div>
        </section>

        {/* 3. Address */}
        <section className="space-y-3">
          <h3 className="border-b border-slate-100 pb-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
            3. Address
          </h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="patient-address" className="mb-1 block text-xs font-semibold text-slate-600">
                Address Line
              </label>
              <input
                id="patient-address"
                type="text"
                value={form.addressLine}
                onChange={(e) => setForm({ ...form, addressLine: e.target.value })}
                placeholder="Street, apartment, landmark"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="patient-city" className="mb-1 block text-xs font-semibold text-slate-600">
                City
              </label>
              <input
                id="patient-city"
                type="text"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="patient-state" className="mb-1 block text-xs font-semibold text-slate-600">
                State
              </label>
              <input
                id="patient-state"
                type="text"
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="patient-postal" className="mb-1 block text-xs font-semibold text-slate-600">
                Postal Code
              </label>
              <input
                id="patient-postal"
                type="text"
                value={form.postalCode}
                onChange={(e) => setForm({ ...form, postalCode: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="patient-country" className="mb-1 block text-xs font-semibold text-slate-600">
                Country
              </label>
              <input
                id="patient-country"
                type="text"
                value={form.country}
                onChange={(e) => setForm({ ...form, country: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>
          </div>
        </section>

        {/* 4. Emergency Contact & Notes */}
        <section className="space-y-3">
          <h3 className="border-b border-slate-100 pb-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
            4. Emergency Contact &amp; Notes
          </h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="patient-ec-name" className="mb-1 block text-xs font-semibold text-slate-600">
                Emergency Contact Name
              </label>
              <input
                id="patient-ec-name"
                type="text"
                value={form.emergencyContactName}
                onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="patient-ec-phone" className="mb-1 block text-xs font-semibold text-slate-600">
                Emergency Contact Phone
              </label>
              <input
                id="patient-ec-phone"
                type="tel"
                value={form.emergencyContactPhone}
                onChange={(e) => setForm({ ...form, emergencyContactPhone: e.target.value })}
                placeholder="+91 98765 00000"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
              {fieldErrors.emergencyContactPhone ? (
                <p className="mt-1 text-xs text-rose-600">{fieldErrors.emergencyContactPhone}</p>
              ) : null}
            </div>

            <div className="sm:col-span-2">
              <label htmlFor="patient-notes" className="mb-1 block text-xs font-semibold text-slate-600">
                Registration Notes
              </label>
              <textarea
                id="patient-notes"
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              />
            </div>
          </div>
        </section>

        {/* 5. Doctor Assignment (Create & Admin only) */}
        {!patient && canAssignOnCreate ? (
          <section className="space-y-3">
            <h3 className="border-b border-slate-100 pb-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              5. Doctor Assignment
            </h3>
            <div>
              <label htmlFor="patient-doctor" className="mb-1 block text-xs font-semibold text-slate-600">
                Primary Doctor <span className="text-rose-500">*</span>
              </label>
              <select
                id="patient-doctor"
                value={form.primaryDoctorId}
                onChange={(e) => setForm({ ...form, primaryDoctorId: e.target.value })}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              >
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.fullName}
                    {d.doctorProfile?.doctorCode ? ` (${d.doctorProfile.doctorCode})` : ''}
                  </option>
                ))}
                {!doctors.some((d) => d.id === user?.id) && user ? (
                  <option value={user.id}>{user.fullName}</option>
                ) : null}
              </select>
            </div>
          </section>
        ) : null}

        <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={handleRequestClose}
            disabled={saving}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-teal-600 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? 'Saving...' : patient ? 'Save Changes' : 'Register Patient'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
