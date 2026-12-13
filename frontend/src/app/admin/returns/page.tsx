'use client';

import { useRealtime } from '@/features/realtime/RealtimeProvider';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { AdminPageHead, Can } from '@/components/admin/AdminShell';
import { Modal } from '@/components/admin/Modal';
import { EmptyState, ErrorAlert, Field, Loading, Pagination, StatusBadge } from '@/components/common/Feedback';
import { useToast } from '@/components/common/Toast';
import { useApi } from '@/hooks/useApi';
import { api, ApiError, errorMessage } from '@/lib/api/client';
import { formatDate, formatPrice, PAYMENT_STATUS_LABEL } from '@/lib/utils/format';
import type { Paged, PaymentStatus } from '@/types';

type ReturnStatus = 'requested' | 'approved' | 'rejected' | 'completed';
type Action = 'approved' | 'rejected' | 'completed';

interface ReturnRow {
  id: number;
  orderId: number;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  grandTotal: number;
  paymentStatus: PaymentStatus;
  reason: string;
  status: ReturnStatus;
  refundAmount: number;
  restocked: boolean;
  resolutionNote: string | null;
  createdAt: string;
  processedAt: string | null;
  deliveredAt: string | null;
}

const STATUS_FILTERS: { value: ReturnStatus | ''; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'requested', label: 'Requested' },
  { value: 'approved', label: 'Approved' },
  { value: 'completed', label: 'Completed' },
  { value: 'rejected', label: 'Rejected' },
];

const NEXT: Record<ReturnStatus, Action[]> = {
  requested: ['approved', 'rejected', 'completed'],
  approved: ['completed', 'rejected'],
  rejected: [],
  completed: [],
};
const ACTION_LABEL: Record<Action, string> = { approved: 'Approve', rejected: 'Reject', completed: 'Complete' };

export default function ReturnsPage() {
  const [status, setStatus] = useState<ReturnStatus | ''>('');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi<Paged<ReturnRow>>('/returns', { status, page, limit: 20 });
  useRealtime(['return.requested', 'order.updated'], () => void reload());
  const [active, setActive] = useState<{ row: ReturnRow; action: Action } | null>(null);

  return (
    <>
      <AdminPageHead title="Returns" description="Review return requests, then complete them to refund and restock." />
      <div className="fb-filters">
        <div className="btn-group flex-wrap" role="group" aria-label="Filter by status">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.value}
              type="button"
              className={`btn btn-sm ${status === f.value ? 'btn-primary' : 'btn-outline-secondary'}`}
              aria-pressed={status === f.value}
              onClick={() => {
                setStatus(f.value);
                setPage(1);
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {error && <ErrorAlert message={error} onRetry={reload} />}
      {loading && !data && <Loading label="Loading returns…" />}
      {data && data.data.length === 0 && (
        <div className="fb-panel">
          <EmptyState title={status ? `No ${status} returns` : 'No returns yet'}>Return requests from customers will appear here.</EmptyState>
        </div>
      )}
      {data && data.data.length > 0 && (
        <>
          <div className="fb-table table-responsive">
            <table className="table">
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Customer</th>
                  <th>Reason</th>
                  <th>Requested</th>
                  <th>Status</th>
                  <th>Payment</th>
                  <th className="num">Refund</th>
                  <th><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/admin/orders/${r.orderId}`} className="fw-semibold text-nowrap">{r.orderNumber}</Link>
                      <div className="small text-muted-fb">{formatPrice(r.grandTotal)}</div>
                    </td>
                    <td>
                      {r.customerName}
                      <div className="small text-muted-fb">{r.customerPhone}</div>
                    </td>
                    <td style={{ minWidth: 200 }}>
                      {r.reason}
                      {r.resolutionNote && <div className="small text-muted-fb">Resolution: {r.resolutionNote}</div>}
                    </td>
                    <td className="text-nowrap small">
                      {formatDate(r.createdAt, true)}
                      {r.deliveredAt && <div className="text-muted-fb">Delivered {formatDate(r.deliveredAt)}</div>}
                    </td>
                    <td>
                      <StatusBadge status={r.status} />
                      {r.restocked && <div className="small text-muted-fb">Restocked</div>}
                    </td>
                    <td><StatusBadge status={r.paymentStatus} label={PAYMENT_STATUS_LABEL[r.paymentStatus]} /></td>
                    <td className="num">{r.refundAmount ? formatPrice(r.refundAmount) : '—'}</td>
                    <td className="text-end">
                      <Can any={['returns.manage']}>
                        <div className="d-flex gap-1 justify-content-end flex-wrap">
                          {NEXT[r.status].map((a) => (
                            <button
                              key={a}
                              type="button"
                              className={`btn btn-sm ${a === 'rejected' ? 'btn-outline-danger' : a === 'completed' ? 'btn-primary' : 'btn-outline-primary'}`}
                              onClick={() => setActive({ row: r, action: a })}
                            >
                              {ACTION_LABEL[a]}
                            </button>
                          ))}
                        </div>
                      </Can>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.meta.page} totalPages={data.meta.totalPages} onPage={setPage} />
        </>
      )}

      {active && (
        <ProcessModal
          key={`${active.row.id}-${active.action}`}
          row={active.row}
          action={active.action}
          onClose={() => setActive(null)}
          onDone={() => {
            setActive(null);
            void reload();
          }}
        />
      )}
    </>
  );
}

function ProcessModal({ row, action, onClose, onDone }: { row: ReturnRow; action: Action; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const collected = row.paymentStatus === 'collected';
  const [refund, setRefund] = useState(collected ? String(row.grandTotal) : '');
  const [restock, setRestock] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setErr(null);
    setFieldErrors({});
    try {
      const body: Record<string, unknown> = { status: action, resolutionNote: note.trim() || null };
      if (action === 'completed') {
        body.restock = restock;
        if (collected && refund !== '') body.refundAmount = Number(refund);
      }
      await api.patch(`/returns/${row.id}`, body);
      toast(action === 'completed' ? 'Return completed.' : action === 'approved' ? 'Return approved.' : 'Return rejected.');
      onDone();
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fieldErrors).length) setFieldErrors(e.fieldErrors);
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const title = `${ACTION_LABEL[action]} return for ${row.orderNumber}`;
  return (
    <Modal
      open
      title={title}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline-secondary" onClick={onClose}>Close</button>
          <button type="button" className={`btn ${action === 'rejected' ? 'btn-danger' : 'btn-primary'}`} onClick={() => submit()} disabled={busy}>
            {busy ? 'Saving…' : ACTION_LABEL[action]}
          </button>
        </>
      }
    >
      <form onSubmit={submit} noValidate>
        <p className="mb-3">
          <strong>{row.customerName}</strong>: {row.reason}
        </p>
        {err && <div className="alert alert-danger py-2 small" role="alert">{err}</div>}
        {action === 'completed' && (
          <>
            {collected ? (
              <Field
                label="Refund amount"
                htmlFor="refund"
                error={fieldErrors.refundAmount}
                hint={`Cash was collected for this order. Refund up to ${formatPrice(row.grandTotal)}; enter 0 for no refund.`}
              >
                <input id="refund" type="number" inputMode="decimal" min={0} step="0.01" max={row.grandTotal} className="form-control" value={refund} onChange={(e) => setRefund(e.target.value)} />
              </Field>
            ) : (
              <p className="small text-muted-fb">
                Payment is “{PAYMENT_STATUS_LABEL[row.paymentStatus]}”, so there is nothing to refund.
              </p>
            )}
            <div className="form-check mb-3">
              <input id="restock" type="checkbox" className="form-check-input" checked={restock} onChange={(e) => setRestock(e.target.checked)} />
              <label htmlFor="restock" className="form-check-label">Put the items back into stock</label>
              <div className="form-text">Only if the fruit is fit to sell again.</div>
            </div>
          </>
        )}
        <Field label={action === 'rejected' ? 'Reason for rejecting' : 'Resolution note (optional)'} htmlFor="resolution" error={fieldErrors.resolutionNote}>
          <textarea id="resolution" className="form-control" rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </form>
    </Modal>
  );
}
