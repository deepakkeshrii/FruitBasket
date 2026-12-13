'use client';

import { useRealtime } from '@/features/realtime/RealtimeProvider';
import Link from 'next/link';
import { useState } from 'react';
import { RequireAuth } from '@/components/account/RequireAuth';
import { EmptyState, ErrorAlert, Loading, Pagination, StatusBadge } from '@/components/common/Feedback';
import { useApi } from '@/hooks/useApi';
import { formatDate, formatPrice, ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL } from '@/lib/utils/format';
import type { OrderSummary, Paged } from '@/types';

function OrdersList() {
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi<Paged<OrderSummary>>('/orders', { page, limit: 10 });
  useRealtime(['order.updated'], () => void reload());

  return (
    <div className="container py-4 py-lg-5">
      <div className="d-flex flex-wrap justify-content-between align-items-end gap-2 mb-4">
        <div>
          <h1 className="h2 mb-1">Your orders</h1>
          <p className="text-muted-fb mb-0">Track deliveries, cancel before packing, or report a problem.</p>
        </div>
        <Link href="/account" className="btn btn-outline-secondary btn-sm">Account</Link>
      </div>
      {error && <ErrorAlert message={error} onRetry={reload} />}
      {loading && !data && <Loading label="Loading your orders…" />}
      {data && !data.data.length && (
        <EmptyState title="No orders yet" action={{ href: '/products', label: 'Start shopping' }}>
          When you place an order it will appear here with live status.
        </EmptyState>
      )}
      {data && data.data.length > 0 && (
        <>
          <ul className="list-unstyled mb-0">
            {data.data.map((o) => (
              <li key={o.id} className="fb-panel mb-3">
                <Link href={`/orders/${o.id}`} className="d-flex gap-3 text-body text-decoration-none">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={o.image ?? '/favicon.svg'} alt="" width={64} height={64} className="rounded-3 bg-light flex-shrink-0 object-fit-cover" />
                  <div className="flex-grow-1 min-w-0">
                    <div className="d-flex flex-wrap justify-content-between gap-2">
                      <strong>{o.orderNumber}</strong>
                      <span className="fw-bold">{formatPrice(o.grandTotal)}</span>
                    </div>
                    <div className="small text-muted-fb mb-2">
                      Placed {formatDate(o.placedAt)} · {o.itemCount} {o.itemCount === 1 ? 'item' : 'items'}
                      {o.channel === 'wholesale' && ' · wholesale'}
                    </div>
                    <div className="d-flex flex-wrap gap-2">
                      <StatusBadge status={o.status} label={ORDER_STATUS_LABEL[o.status]} />
                      <StatusBadge status={o.paymentStatus} label={PAYMENT_STATUS_LABEL[o.paymentStatus]} />
                    </div>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
          <Pagination page={data.meta.page} totalPages={data.meta.totalPages} onPage={setPage} />
        </>
      )}
    </div>
  );
}

export default function OrdersPage() {
  return <RequireAuth>{() => <OrdersList />}</RequireAuth>;
}
