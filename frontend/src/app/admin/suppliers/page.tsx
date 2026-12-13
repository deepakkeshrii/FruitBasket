'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AdminPageHead, Can } from '@/components/admin/AdminShell';
import { SupplierFormModal } from '@/components/admin/SupplierFormModal';
import { EmptyState, ErrorAlert, Loading, StatusBadge } from '@/components/common/Feedback';
import { Icon } from '@/components/common/Icon';
import { useApi, useDebounced } from '@/hooks/useApi';
import { formatPrice } from '@/lib/utils/format';
import type { Supplier } from '@/types/admin-catalog';

export default function SuppliersPage() {
  const [search, setSearch] = useState('');
  const [activeOnly, setActiveOnly] = useState(false);
  const [editing, setEditing] = useState<Supplier | 'new' | null>(null);
  const q = useDebounced(search.trim(), 300);
  const { data, error, loading, reload } = useApi<{ data: Supplier[] }>('/suppliers', { search: q, activeOnly: activeOnly ? 'true' : undefined });
  const rows = data?.data ?? [];
  const outstanding = rows.reduce((s, r) => s + (r.outstanding > 0 ? r.outstanding : 0), 0);

  return (
    <>
      <AdminPageHead
        title="Suppliers"
        description="Who we buy procured fruit from, and what we owe them."
        actions={
          <Can any={['suppliers.manage']}>
            <button type="button" className="btn btn-primary" onClick={() => setEditing('new')}>
              <Icon name="plus" size={18} /> Add supplier
            </button>
          </Can>
        }
      />

      <div className="fb-filters align-items-center" role="search">
        <input type="search" className="form-control" placeholder="Search name, contact, fruit or city" aria-label="Search suppliers" value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="form-check form-switch ms-1">
          <input id="sup-activeonly" type="checkbox" role="switch" className="form-check-input" checked={activeOnly} onChange={(e) => setActiveOnly(e.target.checked)} />
          <label htmlFor="sup-activeonly" className="form-check-label">
            Active only
          </label>
        </div>
      </div>

      {error ? (
        <ErrorAlert message={error} onRetry={reload} />
      ) : loading && !data ? (
        <Loading label="Loading suppliers…" />
      ) : rows.length === 0 ? (
        <EmptyState title={q || activeOnly ? 'No suppliers match' : 'No suppliers yet'}>{q || activeOnly ? 'Try a different search.' : 'Add a supplier to start raising purchase orders.'}</EmptyState>
      ) : (
        <>
          <p className="small text-muted-fb mb-2">
            {rows.length} {rows.length === 1 ? 'supplier' : 'suppliers'} · {formatPrice(outstanding)} outstanding
          </p>
          <div className="table-responsive fb-table">
            <table className="table table-hover align-middle">
              <thead>
                <tr>
                  <th scope="col">Supplier</th>
                  <th scope="col">Contact</th>
                  <th scope="col">Supplies</th>
                  <th scope="col" className="num">Orders</th>
                  <th scope="col" className="num">Purchased</th>
                  <th scope="col" className="num">Outstanding</th>
                  <th scope="col">Status</th>
                  <th scope="col"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.id}>
                    <td>
                      <Link href={`/admin/suppliers/${s.id}`} className="fw-semibold text-decoration-none">
                        {s.name}
                      </Link>
                      <div className="small text-muted-fb">{[s.city, s.state].filter(Boolean).join(', ') || '—'}</div>
                    </td>
                    <td className="small">
                      {s.contactPerson ?? '—'}
                      {s.phone && (
                        <div>
                          <a href={`tel:${s.phone}`}>{s.phone}</a>
                        </div>
                      )}
                    </td>
                    <td className="small" style={{ maxWidth: 260 }}>{s.fruitsSupplied ?? '—'}</td>
                    <td className="num">{s.orderCount}</td>
                    <td className="num">{formatPrice(s.totalPurchased)}</td>
                    <td className={`num ${s.outstanding > 0 ? 'text-danger fw-semibold' : ''}`}>{formatPrice(s.outstanding)}</td>
                    <td>
                      <StatusBadge status={s.isActive ? 'active' : 'inactive'} />
                    </td>
                    <td className="text-end text-nowrap">
                      <Can any={['suppliers.manage']}>
                        <button type="button" className="btn btn-sm btn-outline-secondary me-1" onClick={() => setEditing(s)}>
                          <Icon name="edit" size={16} /> Edit
                        </button>
                      </Can>
                      <Link href={`/admin/suppliers/${s.id}`} className="btn btn-sm btn-outline-secondary">
                        View
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <SupplierFormModal supplier={editing} onClose={() => setEditing(null)} onSaved={() => void reload()} />
    </>
  );
}
