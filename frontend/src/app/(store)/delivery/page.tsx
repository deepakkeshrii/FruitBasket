'use client';

import { useRealtime } from '@/features/realtime/RealtimeProvider';
import { useState, type FormEvent } from 'react';
import { RequireAuth } from '@/components/account/RequireAuth';
import { Modal } from '@/components/admin/Modal';
import { EmptyState, ErrorAlert, Field, Loading, StatusBadge } from '@/components/common/Feedback';
import { Icon } from '@/components/common/Icon';
import { useToast } from '@/components/common/Toast';
import { useApi } from '@/hooks/useApi';
import { api, ApiError, errorMessage } from '@/lib/api/client';
import { formatDate, formatPrice, PAYMENT_STATUS_LABEL } from '@/lib/utils/format';
import type { PaymentStatus, User } from '@/types';

interface Assignment {
  assignmentId: number;
  assignmentStatus: 'assigned' | 'out_for_delivery' | 'delivered' | 'failed';
  assignedAt: string;
  startedAt: string | null;
  completedAt: string | null;
  notes: string | null;
  order: { id: number; orderNumber: string; status: string; grandTotal: number; paymentStatus: PaymentStatus; channel: string; itemCount: number; itemsSummary: string | null };
  address: { fullName: string; phone: string; line1: string; line2: string | null; landmark: string | null; city: string; state: string; pincode: string; deliveryInstructions: string | null };
}

type Filter = 'active' | 'completed';

function Deliveries() {
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>('active');
  const { data, error, loading, reload } = useApi<{ data: Assignment[] }>('/delivery/assignments', { status: filter });
  useRealtime(['delivery.assigned', 'order.updated'], () => void reload());
  const [busyId, setBusyId] = useState<number | null>(null);
  const [closing, setClosing] = useState<Assignment | null>(null);
  const [outcome, setOutcome] = useState({ delivered: true, cashCollected: true, amount: '', notes: '' });
  const [formError, setFormError] = useState<string | null>(null);

  async function start(a: Assignment) {
    setBusyId(a.assignmentId);
    try {
      await api.post(`/delivery/assignments/${a.assignmentId}/start`);
      toast(`${a.order.orderNumber} is out for delivery.`);
      await reload();
    } catch (e) {
      toast(errorMessage(e), 'danger');
    } finally {
      setBusyId(null);
    }
  }

  function openComplete(a: Assignment) {
    setClosing(a);
    setFormError(null);
    setOutcome({ delivered: true, cashCollected: a.order.paymentStatus !== 'collected', amount: String(a.order.grandTotal), notes: '' });
  }

  async function complete(e: FormEvent) {
    e.preventDefault();
    if (!closing) return;
    setBusyId(closing.assignmentId);
    setFormError(null);
    const cash = outcome.delivered && outcome.cashCollected;
    try {
      await api.post(`/delivery/assignments/${closing.assignmentId}/complete`, {
        delivered: outcome.delivered,
        cashCollected: cash,
        amountCollected: cash ? Number(outcome.amount) : undefined,
        notes: outcome.notes.trim() || null,
      });
      toast(outcome.delivered ? `${closing.order.orderNumber} marked delivered.` : `${closing.order.orderNumber} marked not delivered.`);
      setClosing(null);
      await reload();
    } catch (err) {
      setFormError(err instanceof ApiError ? Object.values(err.fieldErrors)[0] ?? err.message : errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  const list = data?.data ?? [];
  const cashDue = list.filter((a) => a.order.paymentStatus === 'pending').reduce((s, a) => s + a.order.grandTotal, 0);

  return (
    <div className="container py-4" style={{ maxWidth: 760 }}>
      <h1 className="h2 mb-1">My deliveries</h1>
      <p className="text-muted-fb mb-3">
        {filter === 'active' ? `${list.length} to deliver · ${formatPrice(cashDue)} cash to collect` : 'Your recent completed runs'}
      </p>
      <div className="btn-group mb-3" role="group" aria-label="Show">
        {(['active', 'completed'] as Filter[]).map((f) => (
          <button key={f} type="button" className={`btn ${filter === f ? 'btn-primary' : 'btn-outline-primary'}`} aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {f === 'active' ? 'To deliver' : 'Completed'}
          </button>
        ))}
      </div>

      {error && <ErrorAlert message={error} onRetry={reload} />}
      {loading && !data && <Loading label="Loading your deliveries…" />}
      {data && !list.length && <EmptyState title={filter === 'active' ? 'Nothing assigned right now' : 'No completed deliveries yet'}>New assignments appear here when dispatch assigns them to you.</EmptyState>}

      <div className="d-grid gap-3">
        {list.map((a) => {
          const addr = a.address;
          const mapQuery = encodeURIComponent([addr.line1, addr.line2, addr.landmark, addr.city, addr.pincode].filter(Boolean).join(', '));
          return (
            <article key={a.assignmentId} className="fb-delivery-card">
              <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                <div>
                  <h2 className="h6 mb-0">{a.order.orderNumber}</h2>
                  <div className="small text-muted-fb">Assigned {formatDate(a.assignedAt, true)}</div>
                </div>
                <StatusBadge status={a.assignmentStatus} />
              </div>
              <div className="mb-2">
                <strong>{addr.fullName}</strong>
                <br />
                {[addr.line1, addr.line2, addr.landmark].filter(Boolean).join(', ')}, {addr.city} {addr.pincode}
              </div>
              {addr.deliveryInstructions && <div className="alert alert-info py-2 small mb-2">Note: {addr.deliveryInstructions}</div>}
              <div className="small text-muted-fb mb-3">{a.order.itemsSummary ?? `${a.order.itemCount} items`}</div>
              <div className="d-flex flex-wrap justify-content-between align-items-center gap-2">
                <div>
                  <div className="small text-muted-fb">{a.order.paymentStatus === 'pending' ? 'Collect in cash' : PAYMENT_STATUS_LABEL[a.order.paymentStatus]}</div>
                  <div className="amount">{formatPrice(a.order.grandTotal)}</div>
                </div>
                <div className="d-flex flex-wrap gap-2">
                  <a href={`tel:${addr.phone}`} className="btn btn-outline-secondary"><Icon name="phone" size={18} /> Call</a>
                  <a href={`https://www.google.com/maps/search/?api=1&query=${mapQuery}`} target="_blank" rel="noopener noreferrer" className="btn btn-outline-secondary">
                    <Icon name="map" size={18} /> Map
                  </a>
                  {a.assignmentStatus === 'assigned' && (
                    <button type="button" className="btn btn-primary" disabled={busyId === a.assignmentId} onClick={() => start(a)}>
                      <Icon name="truck" size={18} /> Start delivery
                    </button>
                  )}
                  {a.assignmentStatus === 'out_for_delivery' && (
                    <button type="button" className="btn btn-primary" onClick={() => openComplete(a)}>
                      <Icon name="check" size={18} /> Finish
                    </button>
                  )}
                </div>
              </div>
              {a.completedAt && <div className="small text-muted-fb mt-2">Completed {formatDate(a.completedAt, true)}{a.notes ? ` · ${a.notes}` : ''}</div>}
            </article>
          );
        })}
      </div>

      <Modal
        open={!!closing}
        title={closing ? `Finish ${closing.order.orderNumber}` : ''}
        onClose={() => busyId === null && setClosing(null)}
        footer={
          <>
            <button type="button" className="btn btn-outline-secondary" onClick={() => setClosing(null)} disabled={busyId !== null}>Back</button>
            <button type="submit" form="complete-form" className="btn btn-primary" disabled={busyId !== null}>{busyId !== null ? 'Saving…' : 'Save'}</button>
          </>
        }
      >
        {closing && (
          <form id="complete-form" onSubmit={complete}>
            {formError && <div className="alert alert-danger py-2">{formError}</div>}
            <fieldset className="mb-3">
              <legend className="form-label fs-6">Was the order delivered?</legend>
              <div className="btn-group w-100" role="group">
                <button type="button" className={`btn ${outcome.delivered ? 'btn-success' : 'btn-outline-success'}`} aria-pressed={outcome.delivered} onClick={() => setOutcome({ ...outcome, delivered: true })}>Delivered</button>
                <button type="button" className={`btn ${!outcome.delivered ? 'btn-danger' : 'btn-outline-danger'}`} aria-pressed={!outcome.delivered} onClick={() => setOutcome({ ...outcome, delivered: false, cashCollected: false })}>Not delivered</button>
              </div>
            </fieldset>
            {outcome.delivered && closing.order.paymentStatus === 'pending' && (
              <>
                <div className="form-check mb-2">
                  <input id="cash" type="checkbox" className="form-check-input" checked={outcome.cashCollected} onChange={(e) => setOutcome({ ...outcome, cashCollected: e.target.checked })} />
                  <label htmlFor="cash" className="form-check-label">I collected the cash</label>
                </div>
                {outcome.cashCollected && (
                  <Field label="Amount collected (₹)" htmlFor="amount" hint={`Order total is ${formatPrice(closing.order.grandTotal)}. The amount must match.`}>
                    <input id="amount" type="number" inputMode="decimal" step="0.01" min={0} className="form-control form-control-lg" value={outcome.amount} onChange={(e) => setOutcome({ ...outcome, amount: e.target.value })} required />
                  </Field>
                )}
              </>
            )}
            <Field label={outcome.delivered ? 'Notes (optional)' : 'What happened?'} htmlFor="notes" className="mb-0">
              <textarea id="notes" className="form-control" rows={2} maxLength={500} value={outcome.notes} onChange={(e) => setOutcome({ ...outcome, notes: e.target.value })} placeholder={outcome.delivered ? '' : 'Customer not reachable, address locked…'} />
            </Field>
          </form>
        )}
      </Modal>
    </div>
  );
}

function DeliveryGate({ user }: { user: User }) {
  if (!user.permissions.includes('delivery.perform')) {
    return (
      <div className="container py-5">
        <h1 className="h3">Delivery staff only</h1>
        <p>This page lists deliveries assigned to FruitBasket riders.</p>
      </div>
    );
  }
  return <Deliveries />;
}

export default function DeliveryPage() {
  return <RequireAuth>{(user) => <DeliveryGate user={user} />}</RequireAuth>;
}
