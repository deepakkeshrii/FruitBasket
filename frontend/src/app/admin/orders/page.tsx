'use client';

import { useRealtime } from '@/features/realtime/RealtimeProvider';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { AdminPageHead } from '@/components/admin/AdminShell';
import { EmptyState, ErrorAlert, Loading, Pagination, StatusBadge } from '@/components/common/Feedback';
import { useApi, useDebounced } from '@/hooks/useApi';
import { formatDate, formatPrice, ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL } from '@/lib/utils/format';
import type { OrderStatus, OrderSummary, Paged, PaymentStatus } from '@/types';

const STATUSES = Object.keys(ORDER_STATUS_LABEL) as OrderStatus[];
const PAYMENT_STATUSES = Object.keys(PAYMENT_STATUS_LABEL) as PaymentStatus[];
const FILTER_KEYS = ['status', 'paymentStatus', 'channel', 'search', 'from', 'to', 'page'] as const;

export default function OrdersPage() {
  return (
    <>
      <AdminPageHead title="Orders" description="Every retail and wholesale order. Filter, search and open an order to update it." />
      <Suspense fallback={<Loading />}>
        <OrdersList />
      </Suspense>
    </>
  );
}

function OrdersList() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const get = (k: string) => params.get(k) ?? '';

  const [search, setSearch] = useState(get('search'));
  const debounced = useDebounced(search, 350);

  const setParams = (patch: Record<string, string>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    if (!('page' in patch)) next.delete('page');
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  // Push the debounced search box into the URL.
  useEffect(() => {
    if (debounced !== get('search')) setParams({ search: debounced });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debounced]);

  const query: Record<string, string> = { limit: '20' };
  for (const k of FILTER_KEYS) if (get(k)) query[k] = get(k);
  const { data, error, loading, reload } = useApi<Paged<OrderSummary>>('/admin/orders', query);
  useRealtime(['order.created', 'order.updated'], () => void reload());
  const filtered = FILTER_KEYS.some((k) => k !== 'page' && get(k));

  return (
    <>
      <form className="fb-filters" role="search" onSubmit={(e) => e.preventDefault()}>
        <input
          type="search"
          className="form-control"
          placeholder="Order number, name, phone or email"
          aria-label="Search orders"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ minWidth: 260 }}
        />
        <select className="form-select" aria-label="Order status" value={get('status')} onChange={(e) => setParams({ status: e.target.value })}>
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{ORDER_STATUS_LABEL[s]}</option>
          ))}
        </select>
        <select className="form-select" aria-label="Payment status" value={get('paymentStatus')} onChange={(e) => setParams({ paymentStatus: e.target.value })}>
          <option value="">All payments</option>
          {PAYMENT_STATUSES.map((s) => (
            <option key={s} value={s}>{PAYMENT_STATUS_LABEL[s]}</option>
          ))}
        </select>
        <select className="form-select" aria-label="Channel" value={get('channel')} onChange={(e) => setParams({ channel: e.target.value })}>
          <option value="">Retail and wholesale</option>
          <option value="retail">Retail</option>
          <option value="wholesale">Wholesale</option>
        </select>
        <div className="d-flex align-items-center gap-1">
          <label htmlFor="orders-from" className="small text-muted-fb">From</label>
          <input id="orders-from" type="date" className="form-control" value={get('from')} max={get('to') || undefined} onChange={(e) => setParams({ from: e.target.value })} />
        </div>
        <div className="d-flex align-items-center gap-1">
          <label htmlFor="orders-to" className="small text-muted-fb">To</label>
          <input id="orders-to" type="date" className="form-control" value={get('to')} min={get('from') || undefined} onChange={(e) => setParams({ to: e.target.value })} />
        </div>
        {filtered && (
          <button
            type="button"
            className="btn btn-link"
            onClick={() => {
              setSearch('');
              router.replace(pathname, { scroll: false });
            }}
          >
            Clear filters
          </button>
        )}
      </form>

      {error && <ErrorAlert message={error} onRetry={reload} />}
      {loading && !data && <Loading label="Loading orders…" />}
      {data && data.data.length === 0 && (
        <div className="fb-panel">
          <EmptyState title={filtered ? 'No orders match these filters' : 'No orders yet'}>
            {filtered ? 'Try a different status, date range or search.' : 'Orders will appear here as customers place them.'}
          </EmptyState>
        </div>
      )}
      {data && data.data.length > 0 && (
        <>
          <p className="small text-muted-fb mb-2" aria-live="polite">
            {data.meta.total} {data.meta.total === 1 ? 'order' : 'orders'}
            {loading && ' · updating…'}
          </p>
          <div className="fb-table table-responsive">
            <table className="table table-hover">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Placed</th>
                  <th>Customer</th>
                  <th>Channel</th>
                  <th>Status</th>
                  <th>Payment</th>
                  <th>Delivery</th>
                  <th className="num">Items</th>
                  <th className="num">Total</th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <Link href={`/admin/orders/${o.id}`} className="fw-semibold text-nowrap">{o.orderNumber}</Link>
                    </td>
                    <td className="text-nowrap">{formatDate(o.placedAt, true)}</td>
                    <td>
                      {o.customerName}
                      <div className="small text-muted-fb">{o.customerPhone}{o.city ? ` · ${o.city}` : ''}</div>
                    </td>
                    <td>{o.channel === 'wholesale' ? 'Wholesale' : 'Retail'}</td>
                    <td><StatusBadge status={o.status} label={ORDER_STATUS_LABEL[o.status]} /></td>
                    <td><StatusBadge status={o.paymentStatus} label={PAYMENT_STATUS_LABEL[o.paymentStatus]} /></td>
                    <td className="small">{o.deliveryStaff ?? <span className="text-muted-fb">Not assigned</span>}</td>
                    <td className="num">{o.itemCount}</td>
                    <td className="num">{formatPrice(o.grandTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.meta.page} totalPages={data.meta.totalPages} onPage={(p) => setParams({ page: String(p) })} />
        </>
      )}
    </>
  );
}
