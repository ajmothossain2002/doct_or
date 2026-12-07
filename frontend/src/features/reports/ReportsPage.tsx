import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Download } from 'lucide-react';
import { EmptyState } from '../../shared/components/EmptyState';
import { ErrorState } from '../../shared/components/ErrorState';
import { LoadingState } from '../../shared/components/LoadingState';
import { api } from '../../shared/services/api';
import type {
  ApiResponse,
  IncomeReportResponse,
  UserRecord,
} from '../../shared/types/api';
import { getApiErrorMessage } from '../../shared/utils/date';
import { hasPermission, useAuthStore } from '../auth/auth.store';
import { listAssignableDoctorsApi } from '../patients/patients.api';

type ReportTab = 'daily' | 'monthly';

export function ReportsPage() {
  const { user } = useAuthStore();
  const canDaily = hasPermission(user, 'reports.daily_income');
  const canMonthly = hasPermission(user, 'reports.monthly_income');
  const isAdminScope = hasPermission(user, 'users.view');

  const [tab, setTab] = useState<ReportTab>(canDaily ? 'daily' : 'monthly');
  const [startDate, setStartDate] = useState(() => {
    const d = new Date(Date.now() - 29 * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  });
  const [endDate, setEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [doctorId, setDoctorId] = useState('');

  const [doctors, setDoctors] = useState<UserRecord[]>([]);
  const [report, setReport] = useState<IncomeReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [repRes, docs] = await Promise.all([
        tab === 'daily'
          ? api.get<ApiResponse<IncomeReportResponse>>('/reports/income/daily', {
              params: {
                startDate,
                endDate,
                doctorId: isAdminScope && doctorId ? doctorId : undefined,
              },
            })
          : api.get<ApiResponse<IncomeReportResponse>>('/reports/income/monthly', {
              params: {
                year,
                doctorId: isAdminScope && doctorId ? doctorId : undefined,
              },
            }),
        isAdminScope ? listAssignableDoctorsApi().catch(() => []) : Promise.resolve([]),
      ]);
      setReport(repRes.data.data);
      setDoctors(docs);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load income report.'));
    } finally {
      setLoading(false);
    }
  }, [tab, startDate, endDate, year, doctorId, isAdminScope]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const exportCsv = () => {
    if (!report) return;
    const headers = [
      'Period',
      'Invoices',
      'Invoiced (INR)',
      'Paid (INR)',
      'Refunded (INR)',
      'Net Collected (INR)',
      'Outstanding (INR)',
    ];
    const lines = [
      headers.join(','),
      ...report.rows.map((r) =>
        [
          r.period,
          r.invoiceCount,
          r.invoicedAmount,
          r.paidAmount,
          r.refundedAmount,
          r.netCollectedAmount,
          r.outstandingAmount,
        ].join(','),
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `doctor-erp-${tab}-income-report.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Income Reports</h1>
          <p className="mt-1 text-sm text-slate-500">
            Track invoiced amounts, actual collections, outstanding balances, and refunds (Asia/Kolkata).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
            {canDaily ? (
              <button
                type="button"
                onClick={() => setTab('daily')}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                  tab === 'daily' ? 'bg-teal-600 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Daily
              </button>
            ) : null}
            {canMonthly ? (
              <button
                type="button"
                onClick={() => setTab('monthly')}
                className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold ${
                  tab === 'monthly'
                    ? 'bg-teal-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Monthly
              </button>
            ) : null}
          </div>

          {report && report.rows.length > 0 ? (
            <button
              type="button"
              onClick={exportCsv}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </button>
          ) : null}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        {tab === 'daily' ? (
          <>
            <div className="flex w-full items-center gap-2 text-xs font-medium text-slate-600 sm:w-auto">
              <span className="w-10 shrink-0 sm:w-auto">From</span>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-sm sm:flex-initial"
              />
            </div>
            <div className="flex w-full items-center gap-2 text-xs font-medium text-slate-600 sm:w-auto">
              <span className="w-10 shrink-0 sm:w-auto">To</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-1.5 text-sm sm:flex-initial"
              />
            </div>
          </>
        ) : (
          <div className="flex w-full items-center gap-2 text-xs font-medium text-slate-600 sm:w-auto">
            <span>Year</span>
            <input
              type="number"
              min={2000}
              max={2100}
              value={year}
              onChange={(e) => setYear(Number(e.target.value) || new Date().getFullYear())}
              className="w-28 rounded-xl border border-slate-200 px-3 py-1.5 text-sm"
            />
          </div>
        )}

        {isAdminScope ? (
          <select
            value={doctorId}
            onChange={(e) => setDoctorId(e.target.value)}
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 sm:w-auto"
          >
            <option value="">All Doctors (System-wide)</option>
            {doctors.map((d) => (
              <option key={d.id} value={d.id}>
                {d.fullName}
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {loading ? (
        <LoadingState label="Generating income report..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadReport} />
      ) : !report ? null : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Invoiced Amount
              </span>
              <p className="mt-2 text-2xl font-bold text-slate-900">
                ₹{report.totals.invoicedAmount}
              </p>
              <p className="mt-1 text-xs text-slate-400">{report.totals.invoiceCount} invoices</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Actually Paid
              </span>
              <p className="mt-2 text-2xl font-bold text-emerald-700">
                ₹{report.totals.paidAmount}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Net collected: ₹{report.totals.netCollectedAmount}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Outstanding Amount
              </span>
              <p className="mt-2 text-2xl font-bold text-amber-700">
                ₹{report.totals.outstandingAmount}
              </p>
              <p className="mt-1 text-xs text-slate-400">Pending collection</p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Refunds
              </span>
              <p className="mt-2 text-2xl font-bold text-rose-700">
                ₹{report.totals.refundedAmount}
              </p>
              <p className="mt-1 text-xs text-slate-400">Recorded refunds</p>
            </div>
          </div>

          {report.rows.length === 0 ? (
            <EmptyState
              title="No financial activity in this period"
              description="Invoices and payments recorded within the selected period will appear here."
            />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
              <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5 text-sm font-semibold text-slate-800">
                <BarChart3 className="h-4 w-4 text-teal-600" />
                {tab === 'daily' ? 'Daily Breakdown' : `Monthly Breakdown (${report.year})`}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <tr>
                      <th className="px-5 py-3">{tab === 'daily' ? 'Date' : 'Month'}</th>
                      <th className="px-5 py-3 text-right">Invoices</th>
                      <th className="px-5 py-3 text-right">Invoiced</th>
                      <th className="px-5 py-3 text-right">Paid</th>
                      <th className="px-5 py-3 text-right">Refunds</th>
                      <th className="px-5 py-3 text-right">Net Collected</th>
                      <th className="px-5 py-3 text-right">Outstanding</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {report.rows.map((r) => (
                      <tr key={r.period} className="hover:bg-slate-50/60">
                        <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-800">
                          {r.period}
                        </td>
                        <td className="px-5 py-3 text-right">{r.invoiceCount}</td>
                        <td className="px-5 py-3 text-right font-medium">₹{r.invoicedAmount}</td>
                        <td className="px-5 py-3 text-right text-emerald-700">₹{r.paidAmount}</td>
                        <td className="px-5 py-3 text-right text-rose-600">₹{r.refundedAmount}</td>
                        <td className="px-5 py-3 text-right font-semibold text-slate-900">
                          ₹{r.netCollectedAmount}
                        </td>
                        <td className="px-5 py-3 text-right text-amber-700">
                          ₹{r.outstandingAmount}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
