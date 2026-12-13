'use client';

import { useRealtime } from '@/features/realtime/RealtimeProvider';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { AdminPageHead, Can } from '@/components/admin/AdminShell';
import { Modal } from '@/components/admin/Modal';
import { ErrorAlert, Field, Loading, StatusBadge } from '@/components/common/Feedback';
import { Icon } from '@/components/common/Icon';
import { useToast } from '@/components/common/Toast';
import { useAuth } from '@/features/auth/AuthProvider';
import { useApi } from '@/hooks/useApi';
import { api, ApiError, errorMessage } from '@/lib/api/client';
import { formatDate, formatPrice, formatQty, humanize, ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL } from '@/lib/utils/format';
import type { OrderDetail, OrderStatus } from '@/types';

interface DeliveryStaff {
  id: number;
  fullName: string;
  phone: string | null;
  activeAssignments: number;
}

const ASSIGNABLE: OrderStatus[] = ['confirmed', 'processing', 'packed'];

export default function AdminOrderPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, loading, reload, setData } = useApi<{ data: OrderDetail }>(`/orders/${id}`);
  useRealtime(['order.updated'], (e) => {
    if (String(e.data.orderId) === String(id) || e.type === 'reconnected') void reload();
  });
  const order = data?.data;
  const update = (o: OrderDetail) => setData({ data: o });

  return (
    <>
      <Link href="/admin/orders" className="small d-inline-flex align-items-center gap-1 mb-2">
        <Icon name="back" size={16} /> All orders
      </Link>
      {error && <ErrorAlert message={error} onRetry={reload} />}
      {loading && !order && <Loading label="Loading order…" />}
      {order && <OrderView order={order} onChange={update} />}
    </>
  );
}

function OrderView({ order, onChange }: { order: OrderDetail; onChange: (o: OrderDetail) => void }) {
  const addr = order.deliveryAddress;
  return (
    <>
      <AdminPageHead
        title={`Order ${order.orderNumber}`}
        description={`Placed ${formatDate(order.placedAt, true)} · ${order.channel === 'wholesale' ? 'Wholesale' : 'Retail'} · ${order.paymentMethod === 'cod' ? 'Cash on delivery' : humanize(order.paymentMethod)}`}
        actions={
          <>
            <StatusBadge status={order.status} label={ORDER_STATUS_LABEL[order.status]} />
            <StatusBadge status={order.paymentStatus} label={PAYMENT_STATUS_LABEL[order.paymentStatus]} />
          </>
        }
      />
      {order.status === 'cancelled' && order.cancelReason && (
        <div className="alert alert-secondary">
          Cancelled {formatDate(order.cancelledAt, true)}. Reason: {order.cancelReason}
        </div>
      )}

      <div className="row g-3">
        <div className="col-lg-8 d-flex flex-column gap-3">
          <section>
            <h2 className="h5">Items</h2>
            <div className="fb-table table-responsive">
              <table className="table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>SKU</th>
                    <th className="num">Quantity</th>
                    <th className="num">Unit price</th>
                    <th className="num">Line total</th>
                  </tr>
                </thead>
                <tbody>
                  {order.items.map((i) => (
                    <tr key={i.id}>
                      <td>
                        <div className="d-flex align-items-center gap-2">
                          {i.image && <img src={i.image} alt="" className="fb-thumb" width={44} height={44} />}
                          <div>
                            {i.name}
                            <div className="small text-muted-fb">{i.sourceType === 'orchard' ? 'From our orchard' : 'Procured'}</div>
                          </div>
                        </div>
                      </td>
                      <td className="small">{i.sku}</td>
                      <td className="num">{formatQty(i.quantity, i.unit)}</td>
                      <td className="num">{formatPrice(i.unitPrice)}</td>
                      <td className="num">{formatPrice(i.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <td colSpan={4} className="text-end">Subtotal</td>
                    <td className="num">{formatPrice(order.totals.subtotal)}</td>
                  </tr>
                  <tr>
                    <td colSpan={4} className="text-end">Delivery</td>
                    <td className="num">{order.totals.deliveryFee ? formatPrice(order.totals.deliveryFee) : 'Free'}</td>
                  </tr>
                  {order.totals.discountTotal > 0 && (
                    <tr>
                      <td colSpan={4} className="text-end">Discount</td>
                      <td className="num">−{formatPrice(order.totals.discountTotal)}</td>
                    </tr>
                  )}
                  <tr>
                    <th colSpan={4} className="text-end">Total</th>
                    <th className="num">{formatPrice(order.totals.grandTotal)}</th>
                  </tr>
                </tfoot>
              </table>
            </div>
          </section>

          <div className="row g-3">
            <div className="col-md-6">
              <section className="fb-panel h-100">
                <h2 className="h6">Customer</h2>
                <p className="mb-1 fw-semibold">{order.customer.name}</p>
                <p className="mb-1"><a href={`tel:${order.customer.phone}`}>{order.customer.phone}</a></p>
                <p className="mb-2"><a href={`mailto:${order.customer.email}`}>{order.customer.email}</a></p>
                <Can any={['customers.view']}>
                  <Link href={`/admin/customers/${order.userId}`} className="small">View customer</Link>
                </Can>
              </section>
            </div>
            <div className="col-md-6">
              <section className="fb-panel h-100">
                <h2 className="h6">Delivery address</h2>
                {addr ? (
                  <address className="mb-0">
                    <strong>{addr.fullName}</strong>, {addr.phone}
                    <br />
                    {addr.line1}
                    {addr.line2 && <>, {addr.line2}</>}
                    {addr.landmark && <><br />Near {addr.landmark}</>}
                    <br />
                    {addr.city}, {addr.state} {addr.pincode}
                    {addr.deliveryInstructions && (
                      <div className="small text-muted-fb mt-2">Instructions: {addr.deliveryInstructions}</div>
                    )}
                  </address>
                ) : (
                  <p className="text-muted-fb mb-0">No address recorded.</p>
                )}
              </section>
            </div>
          </div>

          {order.returns.length > 0 && (
            <section>
              <h2 className="h5">Returns</h2>
              <div className="fb-table table-responsive">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Requested</th>
                      <th>Reason</th>
                      <th>Status</th>
                      <th className="num">Refund</th>
                      <th>Resolution</th>
                    </tr>
                  </thead>
                  <tbody>
                    {order.returns.map((r) => (
                      <tr key={r.id}>
                        <td className="text-nowrap">{formatDate(r.createdAt, true)}</td>
                        <td>{r.reason}</td>
                        <td><StatusBadge status={r.status} /></td>
                        <td className="num">{r.refundAmount ? formatPrice(r.refundAmount) : '—'}</td>
                        <td className="small">
                          {r.resolutionNote ?? '—'}
                          {r.restocked && <div className="text-muted-fb">Restocked</div>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Can any={['returns.manage']}>
                <Link href="/admin/returns" className="small">Manage returns</Link>
              </Can>
            </section>
          )}

          <section className="fb-panel">
            <h2 className="h5">Status history</h2>
            {order.statusHistory.length === 0 ? (
              <p className="text-muted-fb mb-0">No history recorded.</p>
            ) : (
              <ol className="fb-timeline">
                {[...order.statusHistory].reverse().map((h) => (
                  <li key={h.id}>
                    <div className="fw-semibold">
                      {h.fromStatus === h.toStatus
                        ? 'Note'
                        : ORDER_STATUS_LABEL[h.toStatus as OrderStatus] ?? humanize(h.toStatus)}
                    </div>
                    {h.note && <div>{h.note}</div>}
                    <div className="small text-muted-fb">
                      {formatDate(h.createdAt, true)}
                      {h.changedBy && <> · {h.changedBy}</>}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>

        <div className="col-lg-4 d-flex flex-column gap-3">
          <StatusPanel order={order} onChange={onChange} />
          <DeliveryPanel order={order} onChange={onChange} />
          <PaymentPanel order={order} onChange={onChange} />
          <ReturnPanel order={order} onChange={onChange} />
        </div>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ status & cancel
function StatusPanel({ order, onChange }: { order: OrderDetail; onChange: (o: OrderDetail) => void }) {
  const toast = useToast();
  const next = (order.allowedTransitions ?? []).filter((s) => s !== 'cancelled');
  const canCancel = (order.allowedTransitions ?? []).includes('cancelled');
  const [status, setStatus] = useState<OrderStatus | ''>('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);

  if (!next.length && !canCancel) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!status) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await api.patch<{ data: OrderDetail }>(`/orders/${order.id}/status`, { status, note: note.trim() || null });
      onChange(res.data);
      toast(`Order marked ${ORDER_STATUS_LABEL[status].toLowerCase()}.`);
      setStatus('');
      setNote('');
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Can any={['orders.manage']}>
      <section className="fb-panel">
        <h2 className="h6">Update status</h2>
        {next.length > 0 ? (
          <form onSubmit={submit} noValidate>
            {err && <div className="alert alert-danger py-2 small" role="alert">{err}</div>}
            <Field label="Move to" htmlFor="next-status">
              <select id="next-status" className="form-select" value={status} onChange={(e) => setStatus(e.target.value as OrderStatus)} required>
                <option value="">Choose a status</option>
                {next.map((s) => (
                  <option key={s} value={s}>{ORDER_STATUS_LABEL[s]}</option>
                ))}
              </select>
            </Field>
            {status === 'out_for_delivery' && !order.delivery && (
              <p className="small text-warning-emphasis">Assign a delivery person first.</p>
            )}
            <Field label="Note (optional)" htmlFor="status-note">
              <input id="status-note" className="form-control" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
            </Field>
            <button type="submit" className="btn btn-primary w-100" disabled={!status || busy}>
              {busy ? 'Saving…' : 'Update status'}
            </button>
          </form>
        ) : (
          <p className="small text-muted-fb">No further status changes are available.</p>
        )}
        {canCancel && (
          <button type="button" className="btn btn-outline-danger w-100 mt-2" onClick={() => setCancelOpen(true)}>
            Cancel order
          </button>
        )}
        <CancelModal open={cancelOpen} order={order} onClose={() => setCancelOpen(false)} onChange={onChange} />
      </section>
    </Can>
  );
}

function CancelModal({ open, order, onClose, onChange }: { open: boolean; order: OrderDetail; onClose: () => void; onChange: (o: OrderDetail) => void }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [fieldErr, setFieldErr] = useState<string | undefined>();

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (reason.trim().length < 3) {
      setFieldErr('Give a reason of at least 3 characters.');
      return;
    }
    setBusy(true);
    setErr(null);
    setFieldErr(undefined);
    try {
      const res = await api.post<{ data: OrderDetail }>(`/orders/${order.id}/cancel`, { reason: reason.trim() });
      onChange(res.data);
      toast('Order cancelled. Stock has been returned.');
      setReason('');
      onClose();
    } catch (e) {
      if (e instanceof ApiError && e.fieldErrors.reason) setFieldErr(e.fieldErrors.reason);
      else setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      title={`Cancel order ${order.orderNumber}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline-secondary" onClick={onClose}>Keep order</button>
          <button type="button" className="btn btn-danger" onClick={() => submit()} disabled={busy}>
            {busy ? 'Cancelling…' : 'Cancel order'}
          </button>
        </>
      }
    >
      <form onSubmit={submit} noValidate>
        <p>Items go back into stock and the customer sees the reason on their order.</p>
        {err && <div className="alert alert-danger py-2 small" role="alert">{err}</div>}
        <Field label="Reason" htmlFor="cancel-reason" error={fieldErr}>
          <textarea
            id="cancel-reason"
            className={`form-control ${fieldErr ? 'is-invalid' : ''}`}
            rows={3}
            maxLength={300}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            aria-describedby={fieldErr ? 'cancel-reason-error' : undefined}
          />
        </Field>
      </form>
    </Modal>
  );
}

// ------------------------------------------------------------------ delivery
function DeliveryPanel({ order, onChange }: { order: OrderDetail; onChange: (o: OrderDetail) => void }) {
  const { user } = useAuth();
  const toast = useToast();
  const canAssign = !!user?.permissions.includes('orders.assign') && ASSIGNABLE.includes(order.status);
  const staff = useApi<{ data: DeliveryStaff[] }>(canAssign ? '/delivery/staff' : null);
  const [staffId, setStaffId] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const d = order.delivery;

  if (!d && !canAssign) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!staffId) return;
    setBusy(true);
    setErr(null);
    try {
      const res = await api.post<{ data: OrderDetail }>(`/orders/${order.id}/assign`, { deliveryStaffId: Number(staffId), notes: notes.trim() || null });
      onChange(res.data);
      toast(`Delivery assigned to ${res.data.delivery?.staffName ?? 'staff'}.`);
      setStaffId('');
      setNotes('');
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="fb-panel">
      <h2 className="h6">Delivery</h2>
      {d ? (
        <dl className="small mb-3">
          <dt>Delivery person</dt>
          <dd>
            {d.staffName}
            {d.staffPhone && <> · <a href={`tel:${d.staffPhone}`}>{d.staffPhone}</a></>}
          </dd>
          <dt>Status</dt>
          <dd><StatusBadge status={d.status} /></dd>
          <dt>Assigned</dt>
          <dd>{formatDate(d.assignedAt, true)}</dd>
          {d.startedAt && (<><dt>Out for delivery</dt><dd>{formatDate(d.startedAt, true)}</dd></>)}
          {d.completedAt && (<><dt>Completed</dt><dd>{formatDate(d.completedAt, true)}</dd></>)}
          {d.notes && (<><dt>Notes</dt><dd className="mb-0">{d.notes}</dd></>)}
        </dl>
      ) : (
        <p className="small text-muted-fb">No one is assigned yet.</p>
      )}
      {canAssign && (
        <form onSubmit={submit} noValidate>
          {err && <div className="alert alert-danger py-2 small" role="alert">{err}</div>}
          {staff.error && <ErrorAlert message={staff.error} onRetry={staff.reload} />}
          <Field label={d ? 'Reassign to' : 'Assign to'} htmlFor="delivery-staff">
            <select id="delivery-staff" className="form-select" value={staffId} onChange={(e) => setStaffId(e.target.value)} disabled={staff.loading}>
              <option value="">{staff.loading ? 'Loading staff…' : 'Choose delivery staff'}</option>
              {staff.data?.data.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.fullName} ({s.activeAssignments} active)
                </option>
              ))}
            </select>
          </Field>
          {staff.data && staff.data.data.length === 0 && <p className="small text-muted-fb">No active delivery staff found.</p>}
          <Field label="Notes for the driver (optional)" htmlFor="delivery-notes">
            <input id="delivery-notes" className="form-control" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          <button type="submit" className="btn btn-outline-primary w-100" disabled={!staffId || busy}>
            {busy ? 'Assigning…' : d ? 'Reassign delivery' : 'Assign delivery'}
          </button>
        </form>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ payment
function PaymentPanel({ order, onChange }: { order: OrderDetail; onChange: (o: OrderDetail) => void }) {
  const toast = useToast();
  const p = order.payment;
  const [action, setAction] = useState<'collected' | 'failed' | 'refunded' | ''>('');
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  if (!p) return null;

  const options: { value: 'collected' | 'failed' | 'refunded'; label: string }[] = [];
  if (order.status === 'delivered' && (p.status === 'pending' || p.status === 'failed')) options.push({ value: 'collected', label: 'Mark cash collected' });
  if (p.status === 'pending') options.push({ value: 'failed', label: 'Mark not collected' });
  if (p.status === 'collected') options.push({ value: 'refunded', label: 'Record a refund' });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!action) return;
    setBusy(true);
    setErr(null);
    try {
      const body: Record<string, unknown> = { status: action, notes: notes.trim() || null };
      if (action === 'refunded' && amount) body.amount = Number(amount);
      const res = await api.patch<{ data: OrderDetail }>(`/orders/${order.id}/payment`, body);
      onChange(res.data);
      toast('Payment updated.');
      setAction('');
      setAmount('');
      setNotes('');
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="fb-panel">
      <h2 className="h6">Payment</h2>
      <dl className="small mb-3">
        <dt>Method</dt>
        <dd>{p.method === 'cod' ? 'Cash on delivery' : humanize(p.method)}{p.provider ? ` · ${p.provider}` : ''}</dd>
        <dt>Status</dt>
        <dd><StatusBadge status={p.status} label={PAYMENT_STATUS_LABEL[p.status]} /></dd>
        <dt>Amount due</dt>
        <dd>{formatPrice(p.amount)}</dd>
        {p.amountCollected > 0 && (<><dt>Collected</dt><dd>{formatPrice(p.amountCollected)} on {formatDate(p.collectedAt, true)}{p.collectedBy ? ` by ${p.collectedBy}` : ''}</dd></>)}
        {p.amountRefunded > 0 && (<><dt>Refunded</dt><dd>{formatPrice(p.amountRefunded)} on {formatDate(p.refundedAt, true)}</dd></>)}
        {p.notes && (<><dt>Notes</dt><dd className="mb-0">{p.notes}</dd></>)}
      </dl>
      {options.length > 0 && (
        <Can any={['payments.manage']}>
          <form onSubmit={submit} noValidate>
            {err && <div className="alert alert-danger py-2 small" role="alert">{err}</div>}
            <Field label="Update payment" htmlFor="payment-action">
              <select id="payment-action" className="form-select" value={action} onChange={(e) => setAction(e.target.value as typeof action)}>
                <option value="">Choose an action</option>
                {options.map((o) => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </Field>
            {action === 'refunded' && (
              <Field label="Refund amount" htmlFor="refund-amount" hint={`Leave blank to refund the full ${formatPrice(p.amountCollected)}.`}>
                <input id="refund-amount" type="number" inputMode="decimal" min={0.01} step="0.01" max={p.amountCollected} className="form-control" value={amount} onChange={(e) => setAmount(e.target.value)} />
              </Field>
            )}
            <Field label="Notes (optional)" htmlFor="payment-notes">
              <input id="payment-notes" className="form-control" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </Field>
            <button type="submit" className="btn btn-outline-primary w-100" disabled={!action || busy}>
              {busy ? 'Saving…' : 'Save payment'}
            </button>
          </form>
        </Can>
      )}
    </section>
  );
}

// ------------------------------------------------------------------ return on behalf of customer
function ReturnPanel({ order, onChange }: { order: OrderDetail; onChange: (o: OrderDetail) => void }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const open = order.returns.some((r) => r.status === 'requested' || r.status === 'approved');
  if (order.status !== 'delivered' || open) return null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 5) {
      setErr('Give a reason of at least 5 characters.');
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const res = await api.post<{ data: OrderDetail }>(`/orders/${order.id}/returns`, { reason: reason.trim() });
      onChange(res.data);
      toast('Return logged. Review it on the Returns page.');
      setReason('');
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Can any={['returns.manage']}>
      <section className="fb-panel">
        <h2 className="h6">Log a return</h2>
        <p className="small text-muted-fb">For returns reported by phone or at the door.</p>
        <form onSubmit={submit} noValidate>
          <Field label="Reason" htmlFor="return-reason" error={err ?? undefined}>
            <textarea id="return-reason" className={`form-control ${err ? 'is-invalid' : ''}`} rows={2} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <button type="submit" className="btn btn-outline-secondary w-100" disabled={busy}>
            {busy ? 'Saving…' : 'Log return'}
          </button>
        </form>
      </section>
    </Can>
  );
}
