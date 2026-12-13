'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AdminPageHead } from '@/components/admin/AdminShell';
import { EmptyState, ErrorAlert, Loading, Pagination } from '@/components/common/Feedback';
import { useApi, useDebounced } from '@/hooks/useApi';
import { formatDate } from '@/lib/utils/format';
import type { Paged } from '@/types';

interface AuditEntry {
  id: number;
  action: string;
  entityType: string;
  entityId: string | null;
  details: unknown;
  ipAddress: string | null;
  user: { id: number; fullName: string; email: string } | null;
  createdAt: string;
}

/** Entity types written by the backend's audit() calls. */
const ENTITY_TYPES = ['order', 'return', 'user', 'product', 'category', 'orchard_harvest', 'supplier', 'procurement_order', 'expense'];

const entityLink = (type: string, id: string | null) => {
  if (!id) return null;
  if (type === 'order') return `/admin/orders/${id}`;
  return null;
};

export default function AuditPage() {
  const [entityType, setEntityType] = useState('');
  const [action, setAction] = useState('');
  const [userId, setUserId] = useState('');
  const [page, setPage] = useState(1);
  const debouncedAction = useDebounced(action.trim(), 350);
  const debouncedUser = useDebounced(userId.trim(), 350);
  const validUser = /^\d+$/.test(debouncedUser) ? debouncedUser : '';
  const { data, error, loading, reload } = useApi<Paged<AuditEntry>>('/admin/audit-logs', {
    entityType,
    action: debouncedAction,
    userId: validUser,
    page,
    limit: 50,
  });
  const filtered = !!(entityType || debouncedAction || validUser);

  return (
    <>
      <AdminPageHead title="Audit log" description="A record of every sensitive change made by staff, newest first." />
      <form className="fb-filters" role="search" onSubmit={(e) => e.preventDefault()}>
        <select className="form-select" aria-label="Entity type" value={entityType} onChange={(e) => { setEntityType(e.target.value); setPage(1); }}>
          <option value="">All records</option>
          {ENTITY_TYPES.map((t) => (
            <option key={t} value={t}>{t.replace(/_/g, ' ')}</option>
          ))}
        </select>
        <input
          type="search"
          className="form-control"
          placeholder="Action starts with, e.g. order."
          aria-label="Action"
          value={action}
          onChange={(e) => { setAction(e.target.value); setPage(1); }}
        />
        <input
          type="text"
          inputMode="numeric"
          className="form-control"
          placeholder="User ID"
          aria-label="User ID"
          value={userId}
          style={{ maxWidth: 140, minWidth: 120 }}
          onChange={(e) => { setUserId(e.target.value.replace(/\D/g, '')); setPage(1); }}
        />
        {filtered && (
          <button type="button" className="btn btn-link" onClick={() => { setEntityType(''); setAction(''); setUserId(''); setPage(1); }}>
            Clear filters
          </button>
        )}
      </form>

      {error && <ErrorAlert message={error} onRetry={reload} />}
      {loading && !data && <Loading label="Loading audit log…" />}
      {data && data.data.length === 0 && (
        <div className="fb-panel"><EmptyState title={filtered ? 'No entries match' : 'Nothing logged yet'}>{filtered ? 'Try different filters.' : undefined}</EmptyState></div>
      )}
      {data && data.data.length > 0 && (
        <>
          <p className="small text-muted-fb mb-2">{data.meta.total} entries</p>
          <div className="fb-table table-responsive">
            <table className="table align-top">
              <thead>
                <tr>
                  <th>When</th>
                  <th>Who</th>
                  <th>Action</th>
                  <th>Record</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((a) => {
                  const href = entityLink(a.entityType, a.entityId);
                  return (
                    <tr key={a.id}>
                      <td className="text-nowrap small">{formatDate(a.createdAt, true)}</td>
                      <td className="small">
                        {a.user ? (
                          <button type="button" className="btn btn-link btn-sm p-0 text-start" title="Show only this user" onClick={() => { setUserId(String(a.user!.id)); setPage(1); }}>
                            {a.user.fullName}
                          </button>
                        ) : (
                          <span className="text-muted-fb">System</span>
                        )}
                        {a.ipAddress && <div className="text-muted-fb">{a.ipAddress}</div>}
                      </td>
                      <td><code>{a.action}</code></td>
                      <td className="small text-nowrap">
                        {a.entityType.replace(/_/g, ' ')}
                        {a.entityId && (href ? <> <Link href={href}>#{a.entityId}</Link></> : ` #${a.entityId}`)}
                      </td>
                      <td style={{ minWidth: 220 }}>
                        {a.details == null ? (
                          <span className="text-muted-fb small">—</span>
                        ) : (
                          <details>
                            <summary className="small">Show details</summary>
                            <pre className="small bg-light p-2 rounded mb-0 mt-1" style={{ maxWidth: 420, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                              {JSON.stringify(a.details, null, 2)}
                            </pre>
                          </details>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Pagination page={data.meta.page} totalPages={data.meta.totalPages} onPage={setPage} />
        </>
      )}
    </>
  );
}
