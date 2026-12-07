import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Plus, Receipt, Save, Send, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { ErrorState } from '../../shared/components/ErrorState';
import { LoadingState } from '../../shared/components/LoadingState';
import type {
  AppointmentRecord,
  DiscountType,
  InvoiceDetailRecord,
  PatientRecord,
  ServiceRecord,
  UserRecord,
  VisitRecord,
} from '../../shared/types/api';
import { getApiErrorMessage } from '../../shared/utils/date';
import { hasAnyPermission, hasPermission, useAuthStore } from '../auth/auth.store';
import { getAppointmentDetailApi } from '../calendar/calendar.api';
import { listAssignableDoctorsApi, listPatientsApi } from '../patients/patients.api';
import { ServiceFormModal } from '../services/ServiceFormModal';
import { listServicesApi } from '../services/services.api';
import { getVisitDetailApi, listVisitsApi } from '../visits/visits.api';
import {
  createInvoiceApi,
  createVisitInvoiceApi,
  getInvoiceDetailApi,
  issueInvoiceApi,
  updateDraftInvoiceApi,
} from './invoices.api';

interface LineItemDraft {
  serviceId: string;
  description: string;
  quantity: string;
  unitPrice: string;
}

export function InvoiceCreatePage() {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const paramVisitId = searchParams.get('visitId') || '';
  const paramApptId = searchParams.get('appointmentId') || '';
  const paramInvoiceId = searchParams.get('invoiceId') || '';

  const canIssue = hasPermission(user, 'invoices.issue');
  const canViewVisits = hasPermission(user, 'visits.view');
  const canViewServices = hasPermission(user, 'services.view');
  const canCreateService = hasPermission(user, 'services.create');
  const isAdminScope = hasAnyPermission(user, ['services.view_all', 'users.view']);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [editingDraft, setEditingDraft] = useState<InvoiceDetailRecord | null>(null);
  const [selectedVisit, setSelectedVisit] = useState<VisitRecord | null>(null);
  const [selectedAppointment, setSelectedAppointment] = useState<AppointmentRecord | null>(null);
  const [eligibleVisits, setEligibleVisits] = useState<VisitRecord[]>([]);
  const [patients, setPatients] = useState<PatientRecord[]>([]);
  const [catalogServices, setCatalogServices] = useState<ServiceRecord[]>([]);
  const [doctors, setDoctors] = useState<UserRecord[]>([]);
  const [serviceModalRowIdx, setServiceModalRowIdx] = useState<number | null>(null);

  const [visitId, setVisitId] = useState(paramVisitId);
  const [patientId, setPatientId] = useState('');
  const [invoiceDate, setInvoiceDate] = useState(() =>
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date()),
  );
  const [dueDate, setDueDate] = useState('');
  const [currencyCode] = useState('INR');
  const [lineItems, setLineItems] = useState<LineItemDraft[]>([
    { serviceId: '', description: 'Consultation', quantity: '1', unitPrice: '' },
  ]);
  const [discountType, setDiscountType] = useState<DiscountType>('FIXED');
  const [discountValue, setDiscountValue] = useState('0');
  const [taxRate, setTaxRate] = useState('0');
  const [notes, setNotes] = useState('');

  const loadContext = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const servicesPromise = canViewServices
        ? listServicesApi({ page: 1, limit: 100, activeOnly: true })
            .then((r) => r.data)
            .catch(() => [] as ServiceRecord[])
        : Promise.resolve([] as ServiceRecord[]);
      const doctorsPromise = isAdminScope
        ? listAssignableDoctorsApi().catch(() => [] as UserRecord[])
        : Promise.resolve([] as UserRecord[]);

      if (paramInvoiceId) {
        const [draft, svcs, docs] = await Promise.all([
          getInvoiceDetailApi(paramInvoiceId),
          servicesPromise,
          doctorsPromise,
        ]);
        setCatalogServices(svcs);
        setDoctors(docs);
        if (draft.status !== 'DRAFT') {
          navigate(`/invoices/${draft.id}`, { replace: true });
          return;
        }
        setEditingDraft(draft);
        setVisitId(draft.visitId ?? '');
        setPatientId(draft.patientId);
        setInvoiceDate(draft.invoiceDate);
        setDueDate(draft.dueDate ?? '');
        setDiscountType(draft.discountType ?? 'FIXED');
        setDiscountValue(draft.discountValue || '0');
        setTaxRate(draft.taxRate ? String(Number(draft.taxRate)) : '0');
        setNotes(draft.notes ?? '');
        setLineItems(
          draft.lineItems.map((it) => ({
            serviceId: it.serviceId ?? '',
            description: it.description,
            quantity: String(it.quantity),
            unitPrice: it.unitPrice,
          })),
        );
        if (draft.visitId && canViewVisits) {
          const v = await getVisitDetailApi(draft.visitId).catch(() => null);
          setSelectedVisit(v);
        }
      } else if (paramVisitId) {
        const [v, svcs, docs] = await Promise.all([
          getVisitDetailApi(paramVisitId),
          servicesPromise,
          doctorsPromise,
        ]);
        setCatalogServices(svcs);
        setDoctors(docs);
        if (v.invoiceId) {
          navigate(`/invoices/${v.invoiceId}`, { replace: true });
          return;
        }
        setSelectedVisit(v);
        setVisitId(v.id);
        setPatientId(v.patientId);
      } else if (paramApptId) {
        const [appt, svcs, docs] = await Promise.all([
          getAppointmentDetailApi(paramApptId),
          servicesPromise,
          doctorsPromise,
        ]);
        setCatalogServices(svcs);
        setDoctors(docs);
        if (appt.invoiceId) {
          navigate(`/invoices/${appt.invoiceId}`, { replace: true });
          return;
        }
        setSelectedAppointment(appt);
        setPatientId(appt.patientId);
        if (appt.visitId && canViewVisits) {
          const v = await getVisitDetailApi(appt.visitId).catch(() => null);
          setSelectedVisit(v);
          if (v) setVisitId(v.id);
        }
      } else {
        const [visitsRes, patientsRes, svcs, docs] = await Promise.all([
          canViewVisits
            ? listVisitsApi({ page: 1, limit: 100 }).catch(() => ({ data: [] as VisitRecord[] }))
            : Promise.resolve({ data: [] as VisitRecord[] }),
          listPatientsApi({ page: 1, limit: 100 }).catch(() => ({ data: [] as PatientRecord[] })),
          servicesPromise,
          doctorsPromise,
        ]);
        setCatalogServices(svcs);
        setDoctors(docs);
        setEligibleVisits(visitsRes.data.filter((v) => !v.invoiceId));
        setPatients(patientsRes.data);
      }
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load invoice creation context.'));
    } finally {
      setLoading(false);
    }
  }, [paramInvoiceId, paramVisitId, paramApptId, canViewVisits, canViewServices, isAdminScope, navigate]);

  useEffect(() => {
    void loadContext();
  }, [loadContext]);

  const handleSelectVisit = (nextVisitId: string) => {
    setVisitId(nextVisitId);
    const match = eligibleVisits.find((v) => v.id === nextVisitId) ?? null;
    setSelectedVisit(match);
    if (match) {
      setPatientId(match.patientId);
    }
  };

  const previewTotals = useMemo(() => {
    const subtotalPaise = lineItems.reduce((acc, item) => {
      const q = Number(item.quantity);
      const p = Number(item.unitPrice);
      if (!Number.isFinite(q) || !Number.isFinite(p) || q <= 0 || p < 0) return acc;
      return acc + Math.round(q * Math.round(p * 100));
    }, 0);

    const discVal = Number(discountValue) || 0;
    let discountPaise = 0;
    if (discountType === 'PERCENT') {
      discountPaise = Math.round((subtotalPaise * discVal) / 100);
    } else {
      discountPaise = Math.round(discVal * 100);
    }
    const clampedDiscount = Math.min(Math.max(discountPaise, 0), subtotalPaise);
    const taxable = subtotalPaise - clampedDiscount;
    const rateNum = Number(taxRate) || 0;
    const taxPaise = rateNum > 0 ? Math.round((taxable * rateNum) / 100) : 0;
    const totalPaise = taxable + taxPaise;

    return {
      subtotal: (subtotalPaise / 100).toFixed(2),
      discount: (clampedDiscount / 100).toFixed(2),
      tax: (taxPaise / 100).toFixed(2),
      total: (totalPaise / 100).toFixed(2),
    };
  }, [lineItems, discountType, discountValue, taxRate]);

  const submitInvoice = async (targetStatus: 'DRAFT' | 'ISSUED') => {
    if (submitting) return;
    if (!editingDraft && !visitId && !selectedAppointment && !patientId) {
      toast.error('Select a completed visit or patient first.');
      return;
    }

    const parsedItems = lineItems.map((it) => ({
      serviceId: it.serviceId || null,
      description: it.description.trim(),
      quantity: Number(it.quantity),
      unitPrice: Number(it.unitPrice),
    }));

    for (const item of parsedItems) {
      if (item.description.length < 2) {
        toast.error('Each line item requires a description.');
        return;
      }
      if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
        toast.error('Line item days must be greater than 0.');
        return;
      }
      if (
        !Number.isFinite(item.unitPrice) ||
        item.unitPrice < 0 ||
        lineItems.some((raw) => raw.unitPrice.trim() === '')
      ) {
        toast.error('Enter the consultation or service unit price for every line item.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload = {
        invoiceDate,
        dueDate: dueDate || null,
        currencyCode,
        discountType,
        discountValue: Number(discountValue) || 0,
        taxRate: Number(taxRate) > 0 ? Number(taxRate) : null,
        notes: notes.trim() || null,
        lineItems: parsedItems,
      };

      let saved: InvoiceDetailRecord;
      if (editingDraft) {
        saved = await updateDraftInvoiceApi(editingDraft.id, payload);
        if (targetStatus === 'ISSUED') {
          saved = await issueInvoiceApi(saved.id);
        }
        toast.success(targetStatus === 'ISSUED' ? 'Invoice issued.' : 'Draft invoice updated.');
      } else if (visitId) {
        saved = await createVisitInvoiceApi(visitId, { ...payload, status: targetStatus });
        toast.success(
          targetStatus === 'ISSUED' ? 'Invoice created and issued.' : 'Draft invoice saved.',
        );
      } else {
        saved = await createInvoiceApi({
          ...payload,
          appointmentId: selectedAppointment?.id ?? null,
          patientId,
          visitDate: selectedAppointment?.appointmentDate ?? invoiceDate,
          status: targetStatus,
        });
        toast.success(
          targetStatus === 'ISSUED' ? 'Invoice created and issued.' : 'Draft invoice saved.',
        );
      }

      navigate(`/invoices/${saved.id}`, { replace: true });
    } catch (err) {
      toast.error(getApiErrorMessage(err, 'Failed to save invoice.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <LoadingState label="Preparing invoice form..." />;
  if (error) return <ErrorState message={error} onRetry={loadContext} />;

  const trustedContext = selectedVisit
    ? {
        patientLabel: `${selectedVisit.patientName} (${selectedVisit.patientCode})`,
        doctorLabel: `${selectedVisit.doctorName}${selectedVisit.doctorCode ? ` (${selectedVisit.doctorCode})` : ''}`,
        visitLabel: `${selectedVisit.visitCode} · Appointment ${selectedVisit.appointmentCode} on ${selectedVisit.appointmentDate}`,
      }
    : selectedAppointment
      ? {
          patientLabel: `${selectedAppointment.patientName} (${selectedAppointment.patientCode})`,
          doctorLabel: `${selectedAppointment.doctorName}${selectedAppointment.doctorCode ? ` (${selectedAppointment.doctorCode})` : ''}`,
          visitLabel: `Appointment ${selectedAppointment.appointmentCode} on ${selectedAppointment.appointmentDate}`,
        }
      : editingDraft
        ? {
            patientLabel: `${editingDraft.patientName} (${editingDraft.patientCode})`,
            doctorLabel: `${editingDraft.doctorName}${editingDraft.doctorCode ? ` (${editingDraft.doctorCode})` : ''}`,
            visitLabel: editingDraft.visitCode
              ? `Visit ${editingDraft.visitCode} on ${editingDraft.visitDate}`
              : `Visit date ${editingDraft.visitDate}`,
          }
        : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <Link
            to="/invoices"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            aria-label="Back to invoices"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              {editingDraft ? `Edit Draft ${editingDraft.invoiceNumber}` : 'Create Invoice'}
            </h1>
            <p className="mt-0.5 text-sm text-slate-500">
              Enter line items and consultation charges for this specific visit. No doctor fee is pre-assumed.
            </p>
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h2 className="mb-4 text-base font-semibold text-slate-900">
              Trusted Visit &amp; Party Details (Read-Only)
            </h2>

            {trustedContext ? (
              <dl className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-slate-500">Patient</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {trustedContext.patientLabel}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Consulting Doctor</dt>
                  <dd className="mt-0.5 font-semibold text-slate-900">
                    {trustedContext.doctorLabel}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-xs text-slate-500">Visit / Appointment</dt>
                  <dd className="mt-0.5 font-medium text-slate-800">{trustedContext.visitLabel}</dd>
                </div>
              </dl>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Completed Visit (Recommended)
                  </label>
                  <select
                    value={visitId}
                    onChange={(e) => handleSelectVisit(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="">Select completed unbilled visit...</option>
                    {eligibleVisits.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.visitCode} — {v.patientName} ({v.appointmentDate})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">
                    Or Patient (Direct Bill)
                  </label>
                  <select
                    value={patientId}
                    disabled={Boolean(visitId)}
                    onChange={(e) => setPatientId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm disabled:bg-slate-100"
                  >
                    <option value="">Select patient...</option>
                    {patients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.fullName} ({p.patientCode})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="mb-4 grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Invoice Date
                </label>
                <input
                  type="date"
                  value={invoiceDate}
                  onChange={(e) => setInvoiceDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Due Date (optional)
                </label>
                <input
                  type="date"
                  value={dueDate}
                  min={invoiceDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Currency</label>
                <input
                  type="text"
                  value={currencyCode}
                  disabled
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-700"
                />
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">Invoice Line Items</h3>
                <button
                  type="button"
                  onClick={() =>
                    setLineItems((prev) => [
                      ...prev,
                      { serviceId: '', description: '', quantity: '1', unitPrice: '' },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Line Item
                </button>
              </div>

              {lineItems.map((item, idx) => (
                <div
                  key={idx}
                  className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-12 sm:items-end"
                >
                  <div className="sm:col-span-12">
                    <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                      <label className="block text-[11px] font-semibold text-slate-500">
                        Select Service (optional)
                      </label>
                      {canCreateService ? (
                        <button
                          type="button"
                          onClick={() => setServiceModalRowIdx(idx)}
                          className="inline-flex items-center gap-1 rounded-md border border-teal-200 bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-700 hover:bg-teal-100"
                        >
                          <Plus className="h-3 w-3" />
                          Add New Service
                        </button>
                      ) : null}
                    </div>
                    <select
                      value={item.serviceId}
                      onChange={(e) => {
                        const nextId = e.target.value;
                        if (nextId === '__ADD_NEW__') {
                          setServiceModalRowIdx(idx);
                          return;
                        }
                        const matched = catalogServices.find((s) => s.id === nextId);
                        setLineItems((prev) =>
                          prev.map((row, i) =>
                            i === idx
                              ? matched
                                ? {
                                    ...row,
                                    serviceId: matched.id,
                                    description: matched.name,
                                    unitPrice: matched.pricePerDay,
                                  }
                                : { ...row, serviceId: '' }
                              : row,
                          ),
                        );
                      }}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
                    >
                      <option value="">Custom / Manual Item</option>
                      {canCreateService ? (
                        <option value="__ADD_NEW__">+ Add New Service...</option>
                      ) : null}
                      {catalogServices.map((svc) => (
                        <option key={svc.id} value={svc.id}>
                          {svc.name} ({svc.serviceCode}) — {currencyCode} {svc.pricePerDay} / day
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="sm:col-span-6">
                    <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                      Description *
                    </label>
                    <input
                      type="text"
                      value={item.description}
                      onChange={(e) =>
                        setLineItems((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, description: e.target.value } : row,
                          ),
                        )
                      }
                      placeholder="e.g. Specialist Consultation, Follow-up Check"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                      Days
                    </label>
                    <input
                      type="number"
                      step="0.001"
                      min="0.001"
                      value={item.quantity}
                      onChange={(e) =>
                        setLineItems((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, quantity: e.target.value } : row,
                          ),
                        )
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="mb-1 block text-[11px] font-semibold text-slate-500">
                      Price / Day ({currencyCode}) *
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={item.unitPrice}
                      placeholder="Enter fee"
                      onChange={(e) =>
                        setLineItems((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, unitPrice: e.target.value } : row,
                          ),
                        )
                      }
                      className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm"
                    />
                  </div>
                  <div className="flex justify-end sm:col-span-1">
                    <button
                      type="button"
                      disabled={lineItems.length <= 1}
                      onClick={() =>
                        setLineItems((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                      title="Remove item"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Discount Type
                </label>
                <select
                  value={discountType}
                  onChange={(e) => setDiscountType(e.target.value as DiscountType)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="FIXED">Fixed ({currencyCode})</option>
                  <option value="PERCENT">Percentage (%)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Discount Value
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={discountValue}
                  onChange={(e) => setDiscountValue(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Tax Rate % (optional)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  value={taxRate}
                  onChange={(e) => setTaxRate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="mt-4">
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Invoice Notes (optional, non-clinical billing notes)
              </label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Billing instructions or receipt remarks..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="mb-4 flex items-center gap-2 text-base font-semibold text-slate-900">
              <Receipt className="h-5 w-5 text-teal-600" />
              Financial Summary
            </div>
            <p className="mb-4 text-xs text-slate-500">
              Preview only — authoritative totals are recalculated server-side on save.
            </p>
            <dl className="space-y-2.5 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-600">Subtotal</dt>
                <dd className="font-mono font-medium">
                  {currencyCode} {previewTotals.subtotal}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600">Discount</dt>
                <dd className="font-mono text-rose-700">
                  - {currencyCode} {previewTotals.discount}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600">Tax</dt>
                <dd className="font-mono">
                  {currencyCode} {previewTotals.tax}
                </dd>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-3 text-base font-bold text-slate-900">
                <dt>Estimated Total</dt>
                <dd className="font-mono">
                  {currencyCode} {previewTotals.total}
                </dd>
              </div>
            </dl>

            <div className="mt-6 space-y-2.5">
              {canIssue ? (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void submitInvoice('ISSUED')}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60"
                >
                  <Send className="h-4 w-4" />
                  {submitting ? 'Saving...' : editingDraft ? 'Save & Issue Invoice' : 'Create & Issue Invoice'}
                </button>
              ) : null}

              <button
                type="button"
                disabled={submitting}
                onClick={() => void submitInvoice('DRAFT')}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                <Save className="h-4 w-4" />
                {editingDraft ? 'Update Draft' : 'Save as Draft'}
              </button>
            </div>
          </div>
        </div>
      </div>

      <ServiceFormModal
        open={serviceModalRowIdx !== null}
        service={null}
        doctors={doctors}
        onClose={() => setServiceModalRowIdx(null)}
        onSaved={(saved) => {
          if (saved.isActive && !saved.isDeleted) {
            setCatalogServices((prev) => [saved, ...prev.filter((s) => s.id !== saved.id)]);
            if (serviceModalRowIdx !== null) {
              setLineItems((prev) =>
                prev.map((row, i) =>
                  i === serviceModalRowIdx
                    ? {
                        ...row,
                        serviceId: saved.id,
                        description: saved.name,
                        unitPrice: saved.pricePerDay,
                      }
                    : row,
                ),
              );
            }
          }
          setServiceModalRowIdx(null);
        }}
      />
    </div>
  );
}
