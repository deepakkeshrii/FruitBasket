'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { AdminPageHead, Can, StatCard } from '@/components/admin/AdminShell';
import { SupplierFormModal } from '@/components/admin/SupplierFormModal';
import { EmptyState, ErrorAlert, Loading, StatusBadge } from '@/components/common/Feedback';
import { Icon } from '@/components/common/Icon';
import { useApi } from '@/hooks/useApi';
import { formatDate, formatPrice } from '@/lib/utils/format';
import { PAYMENT_METHOD_LABEL, type SupplierDetail } from '@/types/admin-catalog';

export default function SupplierDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, loading, reload, setData } = useApi<{ data: SupplierDetail }>(id ? `/suppliers/${id}` : null);
  const [editing, setEditing] = useState(false);

  if (error) return <ErrorAlert message={error} onRetry={reload} />;
  if (loading && !data) return <Loading label="Loading supplier…" />;
  const s = data?.data;
  if (!s) return null;

  const details: [string, ReactNode][] = [
    ['Contact person', s.contactPerson],
    ['Phone', s.phone ? <a href={`tel:${s.phone}`}>{s.phone}</a> : null],
    ['Email', s.email ? <a href={`mailto:${s.email}`}>{s.email}</a> : null],
    ['GSTIN', s.gstNumber],
    ['Address', [s.address, s.city, s.state].filter(Boolean).join(', ') || null],
    ['Fruits supplied', s.fruitsSupplied],
    ['Payment terms', s.paymentTerms],
    ['Supplier since', formatDate(s.createdAt)],
  ];

  return (
    <>
      <AdminPageHead
        title={s.name}
        description={s.isActive ? 'Active supplier' : 'Inactive supplier: cannot receive new purchase orders'}
        actions={
          <>
            <Link href="/admin/suppliers" className="btn btn-outline-secondary">
              <Icon name="back" size={18} /> Suppliers
            </Link>
            <Can any={['suppliers.manage']}>
              <button type="button" className="btn btn-outline-secondary" onClick={() => setEditing(true)}>
                <Icon name="edit" size={18} /> Edit
              </button>
            </Can>
            {s.isActive && (
              <Can any={['procurement.manage']}>
                <Link href={`/admin/procurement/new?supplierId=${s.id}`} className="btn btn-primary">
                  <Icon name="plus" size={18} /> New purchase order
                </Link>
              </Can>
            )}
          </>
        }
      />

      <div className="row g-3 mb-4">
        <div className="col-6 col-md-3">
          <StatCard label="Purchase orders" value={s.orderCount} />
        </div>
        <div className="col-6 col-md-3">
          <StatCard label="Total purchased" value={formatPrice(s.totalPurchased)} sub="Excludes cancelled orders" />
        </div>
        <div className="col-6 col-md-3">
          <StatCard label="Total paid" value={formatPrice(s.totalPaid)} />
        </div>
        <div className="col-6 col-md-3">
          <StatCard label="Outstanding" value={formatPrice(s.outstanding)} alert={s.outstanding > 0} />
        </div>
      </div>

      <div className="row g-4">
        <div className="col-lg-4">
          <div className="fb-panel">
            <h2 className="h5 mb-3">Details</h2>
            <dl className="mb-0">
              {details.map(([k, v]) => (
                <div key={k} className="mb-2">
                  <dt className="small text-muted-fb fw-normal">{k}</dt>
                  <dd className="mb-0">{v || '—'}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
        <div className="col-lg-8">
          <h2 className="h5">Purchase orders</h2>
          {s.orders.length === 0 ? (
            <EmptyState title="No purchase orders yet" />
          ) : (
            <div className="table-responsive fb-table mb-1">
              <table className="table table-hover align-middle">
                <thead>
                  <tr>
                    <th scope="col">PO</th>
                    <th scope="col">Ordered</th>
                    <th scope="col">Status</th>
                    <th scope="col" className="num">Total</th>
                    <th scope="col" className="num">Balance</th>
                    <th scope="col">Payment</th>
                  </tr>
                </thead>
                <tbody>
                  {s.orders.map((o) => (
                    <tr key={o.id}>
                      <td>
                        <Link href={`/admin/procurement/${o.id}`} className="fw-semibold text-decoration-none text-nowrap">
                          {o.poNumber}
                        </Link>
                        {o.itemsSummary && <div className="small text-muted-fb">{o.itemsSummary}</div>}
                      </td>
                      <td className="text-nowrap">{formatDate(o.orderDate)}</td>
                      <td>
                        <StatusBadge status={o.status} />
                      </td>
                      <td className="num">{formatPrice(o.totalCost)}</td>
                      <td className="num">{formatPrice(o.balanceDue)}</td>
                      <td>{o.status === 'cancelled' ? '—' : <StatusBadge status={o.paymentStatus} />}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {s.orderCount > s.orders.length && (
            <p className="small text-muted-fb">
              Showing the latest {s.orders.length} of {s.orderCount}.{' '}
              <Link href={`/admin/procurement?supplierId=${s.id}`}>See all purchase orders</Link>
            </p>
          )}

          <h2 className="h5 mt-4">Payments</h2>
          {s.payments.length === 0 ? (
            <EmptyState title="No payments recorded" />
          ) : (
            <div className="table-responsive fb-table">
              <table className="table align-middle">
                <thead>
                  <tr>
                    <th scope="col">Paid on</th>
                    <th scope="col">PO</th>
                    <th scope="col">Method</th>
                    <th scope="col">Reference</th>
                    <th scope="col" className="num">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {s.payments.map((p) => (
                    <tr key={p.id}>
                      <td className="text-nowrap">{formatDate(p.paidOn)}</td>
                      <td className="text-nowrap">{p.poNumber}</td>
                      <td>{PAYMENT_METHOD_LABEL[p.method] ?? p.method}</td>
                      <td className="small">
                        {p.reference ?? '—'}
                        {p.notes && <div className="text-muted-fb">{p.notes}</div>}
                      </td>
                      <td className="num">{formatPrice(p.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      <SupplierFormModal supplier={editing ? s : null} onClose={() => setEditing(false)} onSaved={(updated) => setData({ data: updated as SupplierDetail })} />
    </>
  );
}
