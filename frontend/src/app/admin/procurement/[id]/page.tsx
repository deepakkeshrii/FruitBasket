'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { AdminPageHead, Can, StatCard } from '@/components/admin/AdminShell';
import { Modal } from '@/components/admin/Modal';
import { ErrorAlert, Field, Loading, StatusBadge } from '@/components/common/Feedback';
import { Icon } from '@/components/common/Icon';
import { useToast } from '@/components/common/Toast';
import { useApi } from '@/hooks/useApi';
import { ApiError, api, errorMessage } from '@/lib/api/client';
import { formatDate, formatPrice, formatQty } from '@/lib/utils/format';
import { PAYMENT_METHOD_LABEL, todayIso, type PurchaseOrderDetail, type SupplierPaymentMethod } from '@/types/admin-catalog';

type Dialog = 'receive' | 'cancel' | 'pay' | null;

export default function PurchaseOrderPage() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
  const { data, error, loading, reload, setData } = useApi<{ data: PurchaseOrderDetail }>(id ? `/procurement/orders/${id}` : null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [pay, setPay] = useState({ amount: '', paidOn: todayIso(), method: 'bank_transfer' as SupplierPaymentMethod, reference: '', notes: '' });
  const [payFe, setPayFe] = useState<Record<string, string>>({});

  const po = data?.data;

  function openDialog(d: Dialog) {
    setActionError(null);
    setPayFe({});
    if (d === 'pay' && po) setPay({ amount: String(po.balanceDue), paidOn: todayIso(), method: 'bank_transfer', reference: '', notes: '' });
    setDialog(d);
  }

  async function act(path: string, body: unknown, done: string) {
    setBusy(true);
    setActionError(null);
    setPayFe({});
    try {
      const res = await api.post<{ data: PurchaseOrderDetail }>(path, body);
      setData({ data: res.data });
      toast(done);
      setDialog(null);
    } catch (err) {
      setActionError(errorMessage(err));
      if (err instanceof ApiError) setPayFe(err.fieldErrors);
    } finally {
      setBusy(false);
    }
  }

  function submitPayment(e: FormEvent) {
    e.preventDefault();
    void act(
      `/procurement/orders/${id}/payments`,
      {
        amount: pay.amount.trim() === '' ? undefined : Number(pay.amount),
        paidOn: pay.paidOn,
        method: pay.method,
        reference: pay.reference.trim() || null,
        notes: pay.notes.trim() || null,
      },
      'Payment recorded.',
    );
  }

  if (error) return <ErrorAlert message={error} onRetry={reload} />;
  if (loading && !po) return <Loading label="Loading purchase order…" />;
  if (!po) return null;

  const close = () => !busy && setDialog(null);
  const spinner = busy && <span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />;

  return (
    <>
      <AdminPageHead
        title={`Purchase order ${po.poNumber}`}
        description={`${po.supplierName} · ordered ${formatDate(po.orderDate)}${po.createdBy ? ` by ${po.createdBy}` : ''}`}
        actions={
          <>
            <Link href="/admin/procurement" className="btn btn-outline-secondary">
              <Icon name="back" size={18} /> Purchase orders
            </Link>
            {po.status === 'ordered' && (
              <Can any={['procurement.manage']}>
                <button type="button" className="btn btn-outline-danger" onClick={() => openDialog('cancel')}>
                  Cancel order
                </button>
                <button type="button" className="btn btn-primary" onClick={() => openDialog('receive')}>
                  <Icon name="check" size={18} /> Receive stock
                </button>
              </Can>
            )}
            {po.status !== 'cancelled' && po.balanceDue > 0 && (
              <Can any={['supplier_payments.manage']}>
                <button type="button" className="btn btn-outline-primary" onClick={() => openDialog('pay')}>
                  <Icon name="cash" size={18} /> Record payment
                </button>
              </Can>
            )}
          </>
        }
      />

      <div className="d-flex flex-wrap gap-2 mb-3">
        <StatusBadge status={po.status} />
        {po.status !== 'cancelled' && <StatusBadge status={po.paymentStatus} />}
      </div>

      <div className="row g-3 mb-4">
        <div className="col-6 col-md-3">
          <StatCard label="Total" value={formatPrice(po.totalCost)} />
        </div>
        <div className="col-6 col-md-3">
          <StatCard label="Paid" value={formatPrice(po.amountPaid)} />
        </div>
        <div className="col-6 col-md-3">
          <StatCard label="Balance due" value={formatPrice(po.balanceDue)} alert={po.balanceDue > 0} />
        </div>
        <div className="col-6 col-md-3">
          <StatCard
            label={po.status === 'received' ? 'Received' : 'Expected'}
            value={<span className="fs-5">{formatDate(po.status === 'received' ? po.receivedAt : po.expectedDate)}</span>}
          />
        </div>
      </div>

      <div className="row g-4">
        <div className="col-lg-8">
          <h2 className="h5">Items</h2>
          <div className="table-responsive fb-table mb-4">
            <table className="table align-middle">
              <thead>
                <tr>
                  <th scope="col">Product</th>
                  <th scope="col" className="num">Quantity</th>
                  <th scope="col" className="num">Unit cost</th>
                  <th scope="col" className="num">Line total</th>
                  <th scope="col">Expiry</th>
                  <th scope="col">Batch</th>
                </tr>
              </thead>
              <tbody>
                {po.items.map((i) => (
                  <tr key={i.id}>
                    <td>
                      <Link href={`/admin/inventory/${i.productId}`} className="text-decoration-none fw-semibold">
                        {i.productName}
                      </Link>
                      {(i.grade || i.qualityNotes) && <div className="small text-muted-fb">{[i.grade, i.qualityNotes].filter(Boolean).join(' · ')}</div>}
                    </td>
                    <td className="num">{formatQty(i.quantity, i.unit)}</td>
                    <td className="num">{formatPrice(i.unitCost)}</td>
                    <td className="num">{formatPrice(i.lineTotal)}</td>
                    <td className="text-nowrap">{formatDate(i.expiryDate)}</td>
                    <td className="small">
                      {i.batchCode ?? (po.status === 'ordered' ? 'Not received yet' : '—')}
                      {i.batchRemaining != null && <div className="text-muted-fb">{formatQty(i.batchRemaining, i.unit)} left</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" colSpan={3} className="text-end">
                    Total
                  </th>
                  <td className="num fw-semibold">{formatPrice(po.totalCost)}</td>
                  <td colSpan={2} />
                </tr>
              </tfoot>
            </table>
          </div>

          <h2 className="h5">Payments</h2>
          {po.payments.length === 0 ? (
            <p className="text-muted-fb">No payments recorded yet.</p>
          ) : (
            <div className="table-responsive fb-table">
              <table className="table align-middle">
                <thead>
                  <tr>
                    <th scope="col">Paid on</th>
                    <th scope="col">Method</th>
                    <th scope="col">Reference</th>
                    <th scope="col">Recorded by</th>
                    <th scope="col" className="num">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {po.payments.map((p) => (
                    <tr key={p.id}>
                      <td className="text-nowrap">{formatDate(p.paidOn)}</td>
                      <td>{PAYMENT_METHOD_LABEL[p.method] ?? p.method}</td>
                      <td className="small">
                        {p.reference ?? '—'}
                        {p.notes && <div className="text-muted-fb">{p.notes}</div>}
                      </td>
                      <td className="small">{p.recordedBy ?? '—'}</td>
                      <td className="num">{formatPrice(p.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="col-lg-4">
          <div className="fb-panel">
            <h2 className="h5 mb-3">Supplier</h2>
            <p className="mb-1">
              <Link href={`/admin/suppliers/${po.supplierId}`} className="fw-semibold">
                {po.supplierName}
              </Link>
            </p>
            {po.supplierPhone && (
              <p className="mb-3">
                <a href={`tel:${po.supplierPhone}`}>{po.supplierPhone}</a>
              </p>
            )}
            {po.notes && (
              <>
                <h3 className="h6 mt-3">Notes</h3>
                <p className="mb-0" style={{ whiteSpace: 'pre-line' }}>
                  {po.notes}
                </p>
              </>
            )}
          </div>
        </div>
      </div>

      <Modal
        open={dialog === 'receive'}
        title="Receive stock"
        onClose={close}
        footer={
          <>
            <button type="button" className="btn btn-outline-secondary" onClick={close} disabled={busy}>
              Not yet
            </button>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => act(`/procurement/orders/${id}/receive`, {}, 'Stock received and added to inventory.')}>
              {spinner}Receive all items
            </button>
          </>
        }
      >
        {actionError && <ErrorAlert message={actionError} />}
        <p>Each line below becomes a new stock batch, using the quantity, grade and expiry date on the order. Check the delivery matches before confirming.</p>
        <ul className="mb-2">
          {po.items.map((i) => (
            <li key={i.id}>
              {formatQty(i.quantity, i.unit)} {i.productName}
              {i.expiryDate ? `, expires ${formatDate(i.expiryDate)}` : ''}
            </li>
          ))}
        </ul>
        <p className="small text-muted-fb mb-0">
          Partial deliveries are not supported here. If the delivery is short or damaged, receive the order and then record the difference as a stock
          adjustment or spoilage in inventory.
        </p>
      </Modal>

      <Modal
        open={dialog === 'cancel'}
        title="Cancel purchase order?"
        size="sm"
        onClose={close}
        footer={
          <>
            <button type="button" className="btn btn-outline-secondary" onClick={close} disabled={busy}>
              Keep order
            </button>
            <button type="button" className="btn btn-danger" disabled={busy} onClick={() => act(`/procurement/orders/${id}/cancel`, {}, 'Purchase order cancelled.')}>
              {spinner}Cancel order
            </button>
          </>
        }
      >
        {actionError && <ErrorAlert message={actionError} />}
        <p className="mb-0">
          {po.poNumber} will be cancelled and no stock will be received. Orders with payments recorded cannot be cancelled.
        </p>
      </Modal>

      <Modal
        open={dialog === 'pay'}
        title="Record supplier payment"
        onClose={close}
        footer={
          <>
            <button type="button" className="btn btn-outline-secondary" onClick={close} disabled={busy}>
              Cancel
            </button>
            <button type="submit" form="pay-form" className="btn btn-primary" disabled={busy}>
              {spinner}Record payment
            </button>
          </>
        }
      >
        <form id="pay-form" onSubmit={submitPayment} noValidate>
          {actionError && <ErrorAlert message={actionError} />}
          <p className="small text-muted-fb">Balance due: {formatPrice(po.balanceDue)}</p>
          <div className="row g-3">
            <div className="col-6">
              <Field label="Amount (₹)" htmlFor="pay-amount" error={payFe.amount} className="">
                <input
                  id="pay-amount"
                  type="number"
                  min={0}
                  max={po.balanceDue}
                  step="0.01"
                  inputMode="decimal"
                  className={`form-control ${payFe.amount ? 'is-invalid' : ''}`}
                  value={pay.amount}
                  onChange={(e) => setPay({ ...pay, amount: e.target.value })}
                  required
                />
              </Field>
            </div>
            <div className="col-6">
              <Field label="Paid on" htmlFor="pay-paidOn" error={payFe.paidOn} className="">
                <input id="pay-paidOn" type="date" max={todayIso()} className={`form-control ${payFe.paidOn ? 'is-invalid' : ''}`} value={pay.paidOn} onChange={(e) => setPay({ ...pay, paidOn: e.target.value })} required />
              </Field>
            </div>
            <div className="col-6">
              <Field label="Method" htmlFor="pay-method" error={payFe.method} className="">
                <select id="pay-method" className="form-select" value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value as SupplierPaymentMethod })}>
                  {(Object.keys(PAYMENT_METHOD_LABEL) as SupplierPaymentMethod[]).map((m) => (
                    <option key={m} value={m}>
                      {PAYMENT_METHOD_LABEL[m]}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="col-6">
              <Field label="Reference (optional)" htmlFor="pay-reference" error={payFe.reference} hint="UTR, cheque number…" className="">
                <input id="pay-reference" maxLength={100} className="form-control" value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} />
              </Field>
            </div>
            <div className="col-12">
              <Field label="Notes (optional)" htmlFor="pay-notes" error={payFe.notes} className="">
                <textarea id="pay-notes" rows={2} maxLength={300} className="form-control" value={pay.notes} onChange={(e) => setPay({ ...pay, notes: e.target.value })} />
              </Field>
            </div>
          </div>
        </form>
      </Modal>
    </>
  );
}
