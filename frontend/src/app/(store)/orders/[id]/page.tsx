'use client';

import { useRealtime } from '@/features/realtime/RealtimeProvider';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { RequireAuth } from '@/components/account/RequireAuth';
import { Modal } from '@/components/admin/Modal';
import { ErrorAlert, Field, Loading, StatusBadge } from '@/components/common/Feedback';
import { Icon } from '@/components/common/Icon';
import { useToast } from '@/components/common/Toast';
import { useApi } from '@/hooks/useApi';
import { api, ApiError, errorMessage } from '@/lib/api/client';
import { formatDate, formatPrice, formatQty, humanize, ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL } from '@/lib/utils/format';
import type { OrderDetail, OrderStatus } from '@/types';

const TRACK: OrderStatus[] = ['pending', 'confirmed', 'processing', 'packed', 'out_for_delivery', 'delivered'];

function OrderView() {
  const { id } = useParams<{ id: string }>();
  const placed = useSearchParams().get('placed') === '1';
  const toast = useToast();
  const { data, error, loading, reload, setData } = useApi<{ data: OrderDetail }>(`/orders/${id}`);
  useRealtime(['order.updated'], (e) => {
    if (String(e.data.orderId) === String(id) || e.type === 'reconnected') void reload();
  });
  const reviewable = useApi<{ data: { productId: number; slug: string | null; reviewed: boolean }[] }>(data?.data.status === 'delivered' ? `/orders/${id}/reviewable` : null);
  const [dialog, setDialog] = useState<'cancel' | 'return' | null>(null);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  if (loading && !data) return <div className="container py-5"><Loading label="Loading order…" /></div>;
  if (error || !data) return <div className="container py-5"><ErrorAlert message={error ?? 'Order not found.'} onRetry={reload} /></div>;
  const o = data.data;
  const stepIndex = TRACK.indexOf(o.status);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setReasonError(undefined);
    try {
      if (dialog === 'cancel') {
        const res = await api.post<{ data: OrderDetail }>(`/orders/${o.id}/cancel`, { reason });
        setData({ data: res.data });
        toast('Your order has been cancelled.');
      } else {
        await api.post(`/orders/${o.id}/returns`, { reason });
        await reload();
        toast('Return request sent. We will contact you shortly.');
      }
      setDialog(null);
      setReason('');
    } catch (err) {
      setReasonError(err instanceof ApiError ? (err.fieldErrors.reason ?? err.message) : errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="container py-4 py-lg-5">
      {placed && o.status === 'pending' && (
        <div className="alert alert-success d-flex gap-2 align-items-start" role="status">
          <Icon name="check" />
          <div>
            <strong>Thank you, your order is placed.</strong> We&apos;ll confirm it shortly. Please keep {formatPrice(o.totals.grandTotal)} in cash ready for delivery.
          </div>
        </div>
      )}
      <nav aria-label="Breadcrumb" className="small mb-2">
        <Link href="/orders">Your orders</Link> / {o.orderNumber}
      </nav>
      <div className="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-4">
        <div>
          <h1 className="h2 mb-1">Order {o.orderNumber}</h1>
          <p className="text-muted-fb mb-0">Placed {formatDate(o.placedAt, true)}{o.channel === 'wholesale' && ' · wholesale order'}</p>
        </div>
        <div className="d-flex gap-2 flex-wrap">
          {o.canCancel && <button type="button" className="btn btn-outline-danger" onClick={() => setDialog('cancel')}>Cancel order</button>}
          {o.canRequestReturn && <button type="button" className="btn btn-outline-secondary" onClick={() => setDialog('return')}>Report a problem</button>}
        </div>
      </div>

      <section className="fb-panel mb-4" aria-labelledby="track-h">
        <div className="d-flex flex-wrap justify-content-between gap-2 mb-3">
          <h2 id="track-h" className="h5 mb-0">Order status</h2>
          <StatusBadge status={o.status} label={ORDER_STATUS_LABEL[o.status]} />
        </div>
        {stepIndex >= 0 ? (
          <div className="fb-steps" aria-label={`Progress: ${ORDER_STATUS_LABEL[o.status]}`}>
            {TRACK.map((s, i) => (
              <div key={s} className={`step ${i <= stepIndex ? 'done' : ''}`}>
                <span className="d-none d-sm-inline">{ORDER_STATUS_LABEL[s]}</span>
              </div>
            ))}
          </div>
        ) : (
          <p className="mb-0">
            This order was {o.status}{o.cancelledAt ? ` on ${formatDate(o.cancelledAt, true)}` : ''}.{o.cancelReason && ` Reason: ${o.cancelReason}`}
          </p>
        )}
        {o.delivery && o.status === 'out_for_delivery' && (
          <p className="mt-3 mb-0 d-flex gap-2 align-items-center">
            <Icon name="truck" size={18} /> {o.delivery.staffName} is on the way{o.delivery.staffPhone && <> · <a href={`tel:${o.delivery.staffPhone}`}>{o.delivery.staffPhone}</a></>}
          </p>
        )}
      </section>

      <div className="row g-4">
        <div className="col-lg-7">
          <section className="fb-panel mb-4" aria-labelledby="items-h">
            <h2 id="items-h" className="h5 mb-3">Items</h2>
            <ul className="list-unstyled mb-3">
              {o.items.map((i) => (
                <li key={i.id} className="d-flex gap-3 py-2 border-bottom">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={i.image ?? '/favicon.svg'} alt="" width={56} height={56} className="rounded-3 bg-light flex-shrink-0 object-fit-cover" />
                  <div className="flex-grow-1">
                    {i.slug ? <Link href={`/products/${i.slug}`}>{i.name}</Link> : i.name}
                    <div className="small text-muted-fb">{formatQty(i.quantity, i.unit)} × {formatPrice(i.unitPrice)}</div>
                    {(() => {
                      const r = reviewable.data?.data.find((x) => x.productId === i.productId);
                      if (!r || !r.slug) return null;
                      return r.reviewed ? (
                        <Link href={`/products/${r.slug}#reviews`} className="small">See your review</Link>
                      ) : (
                        <Link href={`/products/${r.slug}#reviews`} className="small fw-semibold">Rate this fruit</Link>
                      );
                    })()}
                  </div>
                  <div className="fw-semibold text-nowrap">{formatPrice(i.lineTotal)}</div>
                </li>
              ))}
            </ul>
            <div className="fb-summary-row"><span>Subtotal</span><span>{formatPrice(o.totals.subtotal)}</span></div>
            {o.totals.discountTotal > 0 && <div className="fb-summary-row text-success"><span>Savings</span><span>−{formatPrice(o.totals.discountTotal)}</span></div>}
            <div className="fb-summary-row"><span>Delivery</span><span>{o.totals.deliveryFee ? formatPrice(o.totals.deliveryFee) : 'Free'}</span></div>
            <div className="fb-summary-row total"><span>Total</span><span>{formatPrice(o.totals.grandTotal)}</span></div>
          </section>

          {o.returns.length > 0 && (
            <section className="fb-panel mb-4" aria-labelledby="ret-h">
              <h2 id="ret-h" className="h5 mb-3">Return requests</h2>
              {o.returns.map((r) => (
                <div key={r.id} className="mb-2">
                  <StatusBadge status={r.status} /> <span className="small text-muted-fb">{formatDate(r.createdAt)}</span>
                  <p className="mb-1">{r.reason}</p>
                  {r.resolutionNote && <p className="small mb-1">Our response: {r.resolutionNote}</p>}
                  {r.refundAmount > 0 && <p className="small mb-0">Refund: {formatPrice(r.refundAmount)}</p>}
                </div>
              ))}
            </section>
          )}
        </div>

        <div className="col-lg-5">
          {o.deliveryAddress && (
            <section className="fb-panel mb-4" aria-labelledby="addr-h">
              <h2 id="addr-h" className="h5 mb-2">Delivering to</h2>
              <address className="mb-0">
                <strong>{o.deliveryAddress.fullName}</strong>, {o.deliveryAddress.phone}
                <br />
                {[o.deliveryAddress.line1, o.deliveryAddress.line2, o.deliveryAddress.landmark].filter(Boolean).join(', ')}
                <br />
                {o.deliveryAddress.city}, {o.deliveryAddress.state} {o.deliveryAddress.pincode}
              </address>
              {o.deliveryAddress.deliveryInstructions && <p className="small text-muted-fb mt-2 mb-0">Note: {o.deliveryAddress.deliveryInstructions}</p>}
            </section>
          )}
          <section className="fb-panel mb-4" aria-labelledby="pay-h">
            <h2 id="pay-h" className="h5 mb-2">Payment</h2>
            <p className="mb-1">Cash on delivery</p>
            <StatusBadge status={o.paymentStatus} label={PAYMENT_STATUS_LABEL[o.paymentStatus]} />
            {o.payment?.collectedAt && <p className="small text-muted-fb mt-2 mb-0">Collected {formatDate(o.payment.collectedAt, true)}</p>}
          </section>
          <section className="fb-panel" aria-labelledby="hist-h">
            <h2 id="hist-h" className="h5 mb-3">History</h2>
            <ol className="fb-timeline">
              {[...o.statusHistory].reverse().map((h) => (
                <li key={h.id}>
                  <strong>{ORDER_STATUS_LABEL[h.toStatus as OrderStatus] ?? humanize(h.toStatus)}</strong>
                  <div className="small text-muted-fb">{formatDate(h.createdAt, true)}</div>
                  {h.note && <div className="small">{h.note}</div>}
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>

      <Modal
        open={dialog !== null}
        title={dialog === 'cancel' ? 'Cancel this order?' : 'Report a problem'}
        onClose={() => !busy && setDialog(null)}
        footer={
          <>
            <button type="button" className="btn btn-outline-secondary" onClick={() => setDialog(null)} disabled={busy}>Keep order</button>
            <button type="submit" form="reason-form" className={`btn ${dialog === 'cancel' ? 'btn-danger' : 'btn-primary'}`} disabled={busy}>
              {busy ? 'Sending…' : dialog === 'cancel' ? 'Cancel order' : 'Send request'}
            </button>
          </>
        }
      >
        <form id="reason-form" onSubmit={submit}>
          <p>
            {dialog === 'cancel'
              ? 'You can cancel until the order is packed. Reserved fruit goes back on the shelf.'
              : 'Tell us what was wrong (damaged, missing or poor quality fruit). Returns can be requested within 2 days of delivery.'}
          </p>
          <Field label={dialog === 'cancel' ? 'Reason for cancelling' : 'What went wrong?'} htmlFor="reason" error={reasonError} className="mb-0">
            <textarea id="reason" className={`form-control ${reasonError ? 'is-invalid' : ''}`} rows={3} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} required />
          </Field>
        </form>
      </Modal>
    </div>
  );
}

export default function OrderPage() {
  return (
    <RequireAuth>
      {() => (
        <Suspense fallback={<div className="container py-5"><Loading /></div>}>
          <OrderView />
        </Suspense>
      )}
    </RequireAuth>
  );
}
