import { Fragment, useCallback, useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, Search, ShieldAlert } from 'lucide-react';
import { EmptyState } from '../../shared/components/EmptyState';
import { ErrorState } from '../../shared/components/ErrorState';
import { LoadingState } from '../../shared/components/LoadingState';
import { StatusBadge } from '../../shared/components/StatusBadge';
import { api } from '../../shared/services/api';
import type { ApiResponse, AuditLogRecord, PaginationMeta } from '../../shared/types/api';
import { formatDateTimeIST, getApiErrorMessage } from '../../shared/utils/date';

export function AuditLogsPage() {
  const [logs, setLogs] = useState<AuditLogRecord[]>([]);
  const [meta, setMeta] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data } = await api.get<ApiResponse<AuditLogRecord[], PaginationMeta>>('/audit-logs', {
        params: {
          page,
          limit: 25,
          search: search.trim() || undefined,
          module: moduleFilter || undefined,
          action: actionFilter.trim() || undefined,
          startDate: startDate || undefined,
          endDate: endDate || undefined,
        },
      });
      setLogs(data.data);
      setMeta(data.meta);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load audit logs.'));
    } finally {
      setLoading(false);
    }
  }, [page, search, moduleFilter, actionFilter, startDate, endDate]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Audit Logs</h1>
          <p className="mt-1 text-sm text-slate-500">
            Immutable security and administrative event trail (timestamps displayed in Asia/Kolkata).
          </p>
        </div>
        <StatusBadge variant="slate">
          <ShieldAlert className="h-3.5 w-3.5" />
          Append-Only Trail
        </StatusBadge>
      </div>

      <div className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search actor, action, module..."
            className="w-full rounded-xl border border-slate-200 py-2 pr-3 pl-9 text-sm focus:border-teal-500 focus:outline-none"
          />
        </div>
        <select
          value={moduleFilter}
          onChange={(e) => {
            setModuleFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none"
        >
          <option value="">All Modules</option>
          <option value="auth">auth</option>
          <option value="users">users</option>
          <option value="roles">roles</option>
          <option value="patients">patients</option>
          <option value="services">services</option>
          <option value="calendar">calendar</option>
          <option value="visits">visits</option>
          <option value="invoices">invoices</option>
        </select>
        <input
          type="date"
          value={startDate}
          onChange={(e) => {
            setStartDate(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none"
          aria-label="Start date"
        />
        <input
          type="date"
          value={endDate}
          onChange={(e) => {
            setEndDate(e.target.value);
            setPage(1);
          }}
          className="rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-700 focus:border-teal-500 focus:outline-none"
          aria-label="End date"
        />
      </div>

      {actionFilter ? (
        <div className="flex items-center gap-2 text-xs text-slate-600">
          <span>Filtered by action:</span>
          <StatusBadge variant="sky">{actionFilter}</StatusBadge>
          <button
            type="button"
            onClick={() => setActionFilter('')}
            className="text-teal-700 hover:underline"
          >
            Clear
          </button>
        </div>
      ) : null}

      {loading ? (
        <LoadingState label="Loading audit history..." />
      ) : error ? (
        <ErrorState message={error} onRetry={loadLogs} />
      ) : logs.length === 0 ? (
        <EmptyState
          title="No audit records found"
          description="No events match your current filter criteria."
        />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50/80 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="w-8 px-4 py-3.5" />
                  <th className="px-4 py-3.5">Timestamp (IST)</th>
                  <th className="px-4 py-3.5">Actor</th>
                  <th className="px-4 py-3.5">Action</th>
                  <th className="px-4 py-3.5">Module / Entity</th>
                  <th className="px-4 py-3.5">IP Address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.map((log) => {
                  const isExpanded = expandedId === log.id;
                  const isFailure =
                    log.action.includes('FAILED') ||
                    log.action.includes('BLOCKED') ||
                    log.action.includes('REUSE');
                  return (
                    <Fragment key={log.id}>
                      <tr
                        onClick={() => setExpandedId(isExpanded ? null : log.id)}
                        className="cursor-pointer hover:bg-slate-50/70"
                      >
                        <td className="px-4 py-3 text-slate-400">
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600">
                          {formatDateTimeIST(log.created_at)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="font-medium text-slate-900">
                            {log.actor_name || 'System / Anonymous'}
                          </div>
                          {log.actor_email ? (
                            <div className="text-xs text-slate-400">{log.actor_email}</div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3">
                          <StatusBadge variant={isFailure ? 'rose' : 'emerald'}>
                            {log.action}
                          </StatusBadge>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-700">
                          <span className="font-semibold">{log.module}</span> · {log.entity_type}
                          {log.entity_id ? (
                            <div className="font-mono text-[11px] text-slate-400">
                              {log.entity_id}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-slate-500">
                          {log.ip_address || '—'}
                        </td>
                      </tr>
                      {isExpanded ? (
                        <tr key={`${log.id}-details`} className="bg-slate-50/70">
                          <td colSpan={6} className="px-6 py-4">
                            <div className="grid gap-4 md:grid-cols-2">
                              <div>
                                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                                  Old Values
                                </p>
                                <pre className="max-h-56 overflow-auto rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700">
                                  {log.old_values ? JSON.stringify(log.old_values, null, 2) : 'null'}
                                </pre>
                              </div>
                              <div>
                                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
                                  New Values
                                </p>
                                <pre className="max-h-56 overflow-auto rounded-xl border border-slate-200 bg-white p-3 text-xs text-slate-700">
                                  {log.new_values ? JSON.stringify(log.new_values, null, 2) : 'null'}
                                </pre>
                              </div>
                            </div>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {meta && meta.totalPages > 1 ? (
            <div className="flex flex-col gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <span>
                Page {meta.page} of {meta.totalPages} ({meta.total} entries)
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 font-medium disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
