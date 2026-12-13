'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AdminPageHead } from '@/components/admin/AdminShell';
import { EmptyState, ErrorAlert, Loading, Pagination, StatusBadge } from '@/components/common/Feedback';
import { useApi, useDebounced } from '@/hooks/useApi';
import { formatDate, formatPrice } from '@/lib/utils/format';
import type { Paged } from '@/types';

interface CustomerRow {
  id: number;
  fullName: string;
  email: string;
  phone: string | null;
  status: 'active' | 'suspended';
  type: 'retail' | 'wholesale';
  businessName: string | null;
  wholesaleStatus: string | null;
  orderCount: number;
  totalSpent: number;
  lastOrderAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export default function CustomersPage() {
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const q = useDebounced(search.trim(), 350);
  const { data, error, loading, reload } = useApi<Paged<CustomerRow>>('/admin/customers', { search: q, type, status, page, limit: 20 });
  const filtered = !!(q || type || status);

  return (
    <>
      <AdminPageHead title="Customers" description="Retail and wholesale customer accounts with their order totals." />
      <form className="fb-filters" role="search" onSubmit={(e) => e.preventDefault()}>
        <input
          type="search"
          className="form-control"
          placeholder="Name, email, phone or business"
          aria-label="Search customers"
          value={search}
          style={{ minWidth: 260 }}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <select className="form-select" aria-label="Customer type" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
          <option value="">Retail and wholesale</option>
          <option value="retail">Retail</option>
          <option value="wholesale">Wholesale</option>
        </select>
        <select className="form-select" aria-label="Account status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </select>
      </form>

      {error && <ErrorAlert message={error} onRetry={reload} />}
      {loading && !data && <Loading label="Loading customers…" />}
      {data && data.data.length === 0 && (
        <div className="fb-panel">
          <EmptyState title={filtered ? 'No customers match' : 'No customers yet'}>
            {filtered ? 'Try a different search or filter.' : 'Customers appear here once they register.'}
          </EmptyState>
        </div>
      )}
      {data && data.data.length > 0 && (
        <>
          <p className="small text-muted-fb mb-2">{data.meta.total} {data.meta.total === 1 ? 'customer' : 'customers'}</p>
          <div className="fb-table table-responsive">
            <table className="table table-hover">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Contact</th>
                  <th>Type</th>
                  <th>Status</th>
                  <th className="num">Orders</th>
                  <th className="num">Spent</th>
                  <th>Last order</th>
                  <th>Joined</th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link href={`/admin/customers/${c.id}`} className="fw-semibold">{c.fullName}</Link>
                      {c.businessName && <div className="small text-muted-fb">{c.businessName}</div>}
                    </td>
                    <td className="small">
                      {c.email}
                      {c.phone && <div className="text-muted-fb">{c.phone}</div>}
                    </td>
                    <td>
                      {c.type === 'wholesale' ? 'Wholesale' : 'Retail'}
                      {c.wholesaleStatus && c.wholesaleStatus !== 'approved' && (
                        <div><StatusBadge status={c.wholesaleStatus} /></div>
                      )}
                    </td>
                    <td><StatusBadge status={c.status} /></td>
                    <td className="num">{c.orderCount}</td>
                    <td className="num">{formatPrice(c.totalSpent)}</td>
                    <td className="text-nowrap">{formatDate(c.lastOrderAt)}</td>
                    <td className="text-nowrap">{formatDate(c.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.meta.page} totalPages={data.meta.totalPages} onPage={setPage} />
        </>
      )}
    </>
  );
}
