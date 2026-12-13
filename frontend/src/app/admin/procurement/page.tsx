'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { AdminPageHead, Can } from '@/components/admin/AdminShell';
import { EmptyState, ErrorAlert, Loading, Pagination, StatusBadge } from '@/components/common/Feedback';
import { Icon } from '@/components/common/Icon';
import { useApi } from '@/hooks/useApi';
import { formatDate, formatPrice } from '@/lib/utils/format';
import type { Paged } from '@/types';
import type { PurchaseOrderSummary, Supplier } from '@/types/admin-catalog';

export default function ProcurementPage() {
  return (
    <Suspense fallback={<Loading />}>
      <PurchaseOrders />
    </Suspense>
  );
}

function PurchaseOrders() {
  const params = useSearchParams();
  const [supplierId, setSupplierId] = useState(params.get('supplierId') ?? '');
  const [status, setStatus] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [page, setPage] = useState(1);

  const suppliers = useApi<{ data: Supplier[] }>('/suppliers');
  const { data, error, loading, reload } = useApi<Paged<PurchaseOrderSummary>>('/procurement/orders', { supplierId, status, paymentStatus, page, limit: 20 });
  const filtered = !!(supplierId || status || paymentStatus);
  const change = (fn: (v: string) => void) => (e: { target: { value: string } }) => {
    fn(e.target.value);
    setPage(1);
  };

  return (
    <>
      <AdminPageHead
        title="Purchase orders"
        description="Fruit bought from suppliers. Receiving an order adds its stock to inventory."
        actions={
          <Can any={['procurement.manage']}>
            <Link href="/admin/procurement/new" className="btn btn-primary">
              <Icon name="plus" size={18} /> New purchase order
            </Link>
          </Can>
        }
      />

      <div className="fb-filters">
        <select className="form-select w-auto" aria-label="Supplier" value={supplierId} onChange={change(setSupplierId)}>
          <option value="">All suppliers</option>
          {suppliers.data?.data.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select className="form-select w-auto" aria-label="Status" value={status} onChange={change(setStatus)}>
          <option value="">Any status</option>
          <option value="ordered">Ordered</option>
          <option value="received">Received</option>
          <option value="cancelled">Cancelled</option>
        </select>
        <select className="form-select w-auto" aria-label="Payment" value={paymentStatus} onChange={change(setPaymentStatus)}>
          <option value="">Any payment</option>
          <option value="unpaid">Unpaid</option>
          <option value="partial">Partly paid</option>
          <option value="paid">Paid</option>
        </select>
      </div>

      {error ? (
        <ErrorAlert message={error} onRetry={reload} />
      ) : loading && !data ? (
        <Loading label="Loading purchase orders…" />
      ) : !data || data.data.length === 0 ? (
        <EmptyState title={filtered ? 'No purchase orders match' : 'No purchase orders yet'} action={filtered ? undefined : { href: '/admin/procurement/new', label: 'New purchase order' }}>
          {filtered ? 'Try different filters.' : 'Raise a purchase order when you buy fruit from a supplier.'}
        </EmptyState>
      ) : (
        <>
          <div className="table-responsive fb-table">
            <table className="table table-hover align-middle">
              <thead>
                <tr>
                  <th scope="col">PO</th>
                  <th scope="col">Supplier</th>
                  <th scope="col">Ordered</th>
                  <th scope="col">Expected</th>
                  <th scope="col">Status</th>
                  <th scope="col" className="num">Total</th>
                  <th scope="col" className="num">Balance</th>
                  <th scope="col">Payment</th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <Link href={`/admin/procurement/${o.id}`} className="fw-semibold text-decoration-none text-nowrap">
                        {o.poNumber}
                      </Link>
                      <div className="small text-muted-fb">
                        {o.itemCount} {o.itemCount === 1 ? 'item' : 'items'}
                        {o.itemsSummary ? `: ${o.itemsSummary}` : ''}
                      </div>
                    </td>
                    <td>
                      <Link href={`/admin/suppliers/${o.supplierId}`} className="text-decoration-none">
                        {o.supplierName}
                      </Link>
                    </td>
                    <td className="text-nowrap">{formatDate(o.orderDate)}</td>
                    <td className="text-nowrap">{o.status === 'received' ? <span className="small">Received {formatDate(o.receivedAt)}</span> : formatDate(o.expectedDate)}</td>
                    <td>
                      <StatusBadge status={o.status} />
                    </td>
                    <td className="num">{formatPrice(o.totalCost)}</td>
                    <td className={`num ${o.balanceDue > 0 ? 'fw-semibold' : ''}`}>{formatPrice(o.balanceDue)}</td>
                    <td>{o.status === 'cancelled' ? '—' : <StatusBadge status={o.paymentStatus} />}</td>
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
