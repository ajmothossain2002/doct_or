import { useEffect, useState, type FormEvent } from 'react';
import toast from 'react-hot-toast';
import { Modal } from '../../shared/components/Modal';
import type { ServiceRecord, UserRecord } from '../../shared/types/api';
import { getApiErrorMessage } from '../../shared/utils/date';
import { hasAnyPermission, useAuthStore } from '../auth/auth.store';
import { createServiceApi, updateServiceApi } from './services.api';

interface ServiceFormModalProps {
  open: boolean;
  service: ServiceRecord | null;
  doctors: UserRecord[];
  onClose: () => void;
  onSaved: (saved: ServiceRecord) => void;
}

export function ServiceFormModal({
  open,
  service,
  doctors,
  onClose,
  onSaved,
}: ServiceFormModalProps) {
  const { user } = useAuthStore();
  const isAdminScope = hasAnyPermission(user, ['services.view_all', 'users.view']);

  const [name, setName] = useState('');
  const [pricePerDay, setPricePerDay] = useState('');
  const [description, setDescription] = useState('');
  const [doctorId, setDoctorId] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (service) {
      setName(service.name);
      setPricePerDay(service.pricePerDay);
      setDescription(service.description ?? '');
      setDoctorId(service.doctorId ?? '');
      setIsActive(service.isActive);
    } else {
      setName('');
      setPricePerDay('');
      setDescription('');
      setDoctorId('');
      setIsActive(true);
    }
  }, [open, service]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const parsedPrice = Number(pricePerDay);

    if (trimmedName.length < 2) {
      toast.error('Service name must be at least 2 characters.');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0 || pricePerDay.trim() === '') {
      toast.error('Enter a valid non-negative price per day.');
      return;
    }

    setSaving(true);
    try {
      let saved: ServiceRecord;
      if (service) {
        saved = await updateServiceApi(service.id, {
          name: trimmedName,
          pricePerDay: parsedPrice,
          description: description.trim() || null,
          isActive,
        });
        toast.success(`Service "${saved.name}" updated.`);
      } else {
        saved = await createServiceApi({
          name: trimmedName,
          pricePerDay: parsedPrice,
          description: description.trim() || null,
          doctorId: isAdminScope ? doctorId || null : undefined,
          isActive,
        });
        toast.success(`Service "${saved.name}" (${saved.serviceCode}) added.`);
      }
      onSaved(saved);
      onClose();
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to save service.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={service ? `Edit Service (${service.serviceCode})` : 'Add Service'}
      subtitle="Define a clinical service or room/care charge with its daily rate (INR)."
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">
            Service Name *
          </label>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. General Ward Bed, Physiotherapy Session, Follow-up Care"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Price per Day (INR) *
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              required
              value={pricePerDay}
              onChange={(e) => setPricePerDay(e.target.value)}
              placeholder="0.00"
              className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>

          {isAdminScope && !service ? (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Scope / Doctor
              </label>
              <select
                value={doctorId}
                onChange={(e) => setDoctorId(e.target.value)}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
              >
                <option value="">Clinic-Wide (All Doctors)</option>
                {doctors.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.fullName}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex items-end pb-2">
              <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-teal-600"
                />
                Active for invoicing
              </label>
            </div>
          )}
        </div>

        {isAdminScope && !service ? (
          <div>
            <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-slate-300 text-teal-600"
              />
              Active for invoicing
            </label>
          </div>
        ) : null}

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">
            Description (optional)
          </label>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional notes or billing description..."
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
          />
        </div>

        <div className="flex justify-end gap-3 pt-2">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
          >
            {saving ? 'Saving...' : service ? 'Save Changes' : 'Create Service'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
