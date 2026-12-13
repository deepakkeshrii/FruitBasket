'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { AdminPageHead, Can, StatCard } from '@/components/admin/AdminShell';
import { Modal } from '@/components/admin/Modal';
import { EmptyState, ErrorAlert, Loading, StatusBadge } from '@/components/common/Feedback';
import { Icon } from '@/components/common/Icon';
import { useToast } from '@/components/common/Toast';
import { useApi } from '@/hooks/useApi';
import { api, errorMessage } from '@/lib/api/client';
import { formatDate, formatPrice, humanize, ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL } from '@/lib/utils/format';
import type { Address, OrderSummary } from '@/types';

interface CustomerDetail {
  id: number;
  fullName: string;
  email: string;
  phone: string | null;
  status: 'active' | 'suspended';
  roles: string[];
  createdAt: string;
  lastLoginAt: string | null;
  orderCount: number;
  totalSpent: number;
  wholesale: {
    businessName: string;
    businessType: string | null;
    gstNumber: string | null;
    businessAddress: string | null;
    city: string | null;
    state: string | null;
    pincode: string | null;
    status: string;
    reviewNotes: string | null;
    expectedMonthlyVolumeKg: number | null;
  } | null;
  addresses: Address[];
  orders: OrderSummary[];
}

export default function CustomerPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, loading, reload, setData } = useApi<{ data: CustomerDetail }>(`/admin/customers/${id}`);
  const c = data?.data;

  return (
    <>
      <Link href="/admin/customers" className="small d-inline-flex align-items-center gap-1 mb-2">
        <Icon name="back" size={16} /> All customers
      </Link>
      {error && <ErrorAlert message={error} onRetry={reload} />}
      {loading && !c && <Loading label="Loading customer…" />}
      {c && <CustomerView c={c} onChange={(next) => setData({ data: next })} />}
    </>
  );
}

function CustomerView({ c, onChange }: { c: CustomerDetail; onChange: (c: CustomerDetail) => void }) {
  const toast = useToast();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const suspending = c.status === 'active';

  const toggle = async () => {
    setBusy(true);
    setErr(null);
    try {
      const res = await api.patch<{ data: CustomerDetail }>(`/admin/customers/${c.id}/status`, { status: suspending ? 'suspended' : 'active' });
      onChange(res.data);
      toast(suspending ? 'Account suspended. The customer has been signed out.' : 'Account reactivated.');
      setConfirm(false);
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const w = c.wholesale;
  return (
    <>
      <AdminPageHead
        title={c.fullName}
        description={`Customer since ${formatDate(c.createdAt)} · Last sign-in ${c.lastLoginAt ? formatDate(c.lastLoginAt, true) : 'never'}`}
        actions={
          <>
            <StatusBadge status={c.status} />
            <Can any={['customers.manage']}>
              <button type="button" className={`btn btn-sm ${suspending ? 'btn-outline-danger' : 'btn-outline-primary'}`} onClick={() => setConfirm(true)}>
                {suspending ? 'Suspend account' : 'Reactivate account'}
              </button>
            </Can>
          </>
        }
      />

      <div className="row g-3 mb-4">
        <div className="col-6 col-md-3"><StatCard label="Orders" value={c.orderCount} /></div>
        <div className="col-6 col-md-3"><StatCard label="Total spent" value={formatPrice(c.totalSpent)} sub="Excludes cancelled and returned" /></div>
        <div className="col-6 col-md-3"><StatCard label="Type" value={w ? 'Wholesale' : 'Retail'} sub={c.roles.map(humanize).join(', ')} /></div>
        <div className="col-6 col-md-3"><StatCard label="Saved addresses" value={c.addresses.length} /></div>
      </div>

      <div className="row g-3 mb-4">
        <div className="col-md-6 col-xl-4">
          <section className="fb-panel h-100">
            <h2 className="h6">Contact</h2>
            <p className="mb-1"><a href={`mailto:${c.email}`}>{c.email}</a></p>
            <p className="mb-0">{c.phone ? <a href={`tel:${c.phone}`}>{c.phone}</a> : <span className="text-muted-fb">No phone</span>}</p>
          </section>
        </div>
        {w && (
          <div className="col-md-6 col-xl-4">
            <section className="fb-panel h-100">
              <div className="d-flex justify-content-between align-items-start gap-2">
                <h2 className="h6">Wholesale business</h2>
                <StatusBadge status={w.status} />
              </div>
              <p className="mb-1 fw-semibold">{w.businessName}</p>
              <dl className="small mb-0">
                {w.businessType && (<><dt>Business type</dt><dd>{humanize(w.businessType)}</dd></>)}
                {w.gstNumber && (<><dt>GSTIN</dt><dd>{w.gstNumber}</dd></>)}
                {(w.businessAddress || w.city) && (
                  <>
                    <dt>Address</dt>
                    <dd>{[w.businessAddress, w.city, w.state, w.pincode].filter(Boolean).join(', ')}</dd>
                  </>
                )}
                {w.expectedMonthlyVolumeKg != null && (<><dt>Expected volume</dt><dd>{w.expectedMonthlyVolumeKg} kg a month</dd></>)}
                {w.reviewNotes && (<><dt>Review notes</dt><dd className="mb-0">{w.reviewNotes}</dd></>)}
              </dl>
              <Can any={['wholesale.manage']}>
                <Link href="/admin/wholesale" className="small">Manage wholesale applications</Link>
              </Can>
            </section>
          </div>
        )}
        <div className="col-xl-4 col-md-12">
          <section className="fb-panel h-100">
            <h2 className="h6">Addresses</h2>
            {c.addresses.length === 0 ? (
              <p className="text-muted-fb mb-0">No saved addresses.</p>
            ) : (
              <ul className="list-unstyled mb-0 d-flex flex-column gap-3">
                {c.addresses.map((a) => (
                  <li key={a.id} className="small">
                    <strong>{a.label}</strong>
                    {a.isDefault && <span className="ms-2 fb-status is-success">Default</span>}
                    <div>{a.fullName}, {a.phone}</div>
                    <div>
                      {a.line1}
                      {a.line2 && `, ${a.line2}`}
                      {a.landmark && `, near ${a.landmark}`}
                    </div>
                    <div>{a.city}, {a.state} {a.pincode}</div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <section>
        <h2 className="h5">Order history</h2>
        {c.orders.length === 0 ? (
          <div className="fb-panel"><EmptyState title="No orders yet">This customer has not placed an order.</EmptyState></div>
        ) : (
          <>
            <div className="fb-table table-responsive">
              <table className="table table-hover">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Placed</th>
                    <th>Channel</th>
                    <th>Status</th>
                    <th>Payment</th>
                    <th className="num">Items</th>
                    <th className="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {c.orders.map((o) => (
                    <tr key={o.id}>
                      <td><Link href={`/admin/orders/${o.id}`} className="fw-semibold text-nowrap">{o.orderNumber}</Link></td>
                      <td className="text-nowrap">{formatDate(o.placedAt, true)}</td>
                      <td>{o.channel === 'wholesale' ? 'Wholesale' : 'Retail'}</td>
                      <td><StatusBadge status={o.status} label={ORDER_STATUS_LABEL[o.status]} /></td>
                      <td><StatusBadge status={o.paymentStatus} label={PAYMENT_STATUS_LABEL[o.paymentStatus]} /></td>
                      <td className="num">{o.itemCount}</td>
                      <td className="num">{formatPrice(o.grandTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {c.orderCount > c.orders.length && (
              <p className="small text-muted-fb mt-2">Showing the latest {c.orders.length} of {c.orderCount} orders.</p>
            )}
          </>
        )}
      </section>

      <Modal
        open={confirm}
        title={suspending ? 'Suspend this account?' : 'Reactivate this account?'}
        onClose={() => setConfirm(false)}
        footer={
          <>
            <button type="button" className="btn btn-outline-secondary" onClick={() => setConfirm(false)}>Cancel</button>
            <button type="button" className={`btn ${suspending ? 'btn-danger' : 'btn-primary'}`} onClick={toggle} disabled={busy}>
              {busy ? 'Saving…' : suspending ? 'Suspend' : 'Reactivate'}
            </button>
          </>
        }
      >
        {err && <div className="alert alert-danger py-2 small" role="alert">{err}</div>}
        <p className="mb-0">
          {suspending
            ? `${c.fullName} will be signed out everywhere and won't be able to sign in or place orders until reactivated. Existing orders are not affected.`
            : `${c.fullName} will be able to sign in and place orders again.`}
        </p>
      </Modal>
    </>
  );
}
