'use client';

import { useRealtime } from '@/features/realtime/RealtimeProvider';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { AdminPageHead, Can } from '@/components/admin/AdminShell';
import { Modal } from '@/components/admin/Modal';
import { EmptyState, ErrorAlert, Field, Loading, Pagination, StatusBadge } from '@/components/common/Feedback';
import { useToast } from '@/components/common/Toast';
import { useApi } from '@/hooks/useApi';
import { api, errorMessage } from '@/lib/api/client';
import { formatDate, humanize } from '@/lib/utils/format';
import type { Paged } from '@/types';

type AppStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

interface Application {
  userId: number;
  fullName: string;
  email: string;
  phone: string | null;
  businessName: string;
  businessType: string | null;
  gstNumber: string | null;
  businessAddress: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  expectedMonthlyVolumeKg: number | null;
  status: AppStatus;
  reviewNotes: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  wholesaleOrders: number;
  appliedAt: string;
}

const FILTERS: { value: AppStatus | ''; label: string }[] = [
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'suspended', label: 'Suspended' },
  { value: '', label: 'All' },
];

/** Review decisions the API accepts from each status (approved accounts are suspended, not rejected). */
const DECISIONS: Record<AppStatus, { to: AppStatus; label: string; tone: string }[]> = {
  pending: [
    { to: 'approved', label: 'Approve', tone: 'btn-primary' },
    { to: 'rejected', label: 'Reject', tone: 'btn-outline-danger' },
  ],
  approved: [{ to: 'suspended', label: 'Suspend', tone: 'btn-outline-danger' }],
  rejected: [{ to: 'approved', label: 'Approve', tone: 'btn-outline-primary' }],
  suspended: [{ to: 'approved', label: 'Reinstate', tone: 'btn-outline-primary' }],
};

export default function WholesalePage() {
  const [status, setStatus] = useState<AppStatus | ''>('pending');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi<Paged<Application>>('/wholesale/applications', { status, page, limit: 20 });
  useRealtime(['wholesale.application', 'wholesale.reviewed'], () => void reload());
  const [review, setReview] = useState<{ app: Application; to: AppStatus; label: string } | null>(null);

  return (
    <>
      <AdminPageHead title="Wholesale applications" description="Review businesses applying to buy at wholesale prices." />
      <div className="fb-filters">
        <div className="btn-group flex-wrap" role="group" aria-label="Filter by status">
          {FILTERS.map((f) => (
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
      {loading && !data && <Loading label="Loading applications…" />}
      {data && data.data.length === 0 && (
        <div className="fb-panel">
          <EmptyState title={status === 'pending' ? 'No applications waiting' : 'No applications here'}>
            {status === 'pending' ? 'New wholesale sign-ups will appear here for review.' : 'Try another status.'}
          </EmptyState>
        </div>
      )}
      {data && data.data.length > 0 && (
        <>
          <div className="row g-3">
            {data.data.map((a) => (
              <div key={a.userId} className="col-lg-6">
                <article className="fb-panel h-100 d-flex flex-column">
                  <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                    <div>
                      <h2 className="h5 mb-0">{a.businessName}</h2>
                      <div className="small text-muted-fb">
                        {a.businessType ? humanize(a.businessType) : 'Business'} · applied {formatDate(a.appliedAt)}
                      </div>
                    </div>
                    <StatusBadge status={a.status} />
                  </div>
                  <dl className="row small mb-2">
                    <dt className="col-sm-4">Contact</dt>
                    <dd className="col-sm-8">
                      <Can any={['customers.view']}>
                        <Link href={`/admin/customers/${a.userId}`}>{a.fullName}</Link>
                      </Can>
                      <span className="d-block">{a.email}{a.phone ? ` · ${a.phone}` : ''}</span>
                    </dd>
                    <dt className="col-sm-4">GSTIN</dt>
                    <dd className="col-sm-8">{a.gstNumber ?? <span className="text-muted-fb">Not provided</span>}</dd>
                    <dt className="col-sm-4">Address</dt>
                    <dd className="col-sm-8">{[a.businessAddress, a.city, a.state, a.pincode].filter(Boolean).join(', ') || '—'}</dd>
                    <dt className="col-sm-4">Expected volume</dt>
                    <dd className="col-sm-8">{a.expectedMonthlyVolumeKg != null ? `${a.expectedMonthlyVolumeKg} kg a month` : '—'}</dd>
                    <dt className="col-sm-4">Wholesale orders</dt>
                    <dd className="col-sm-8">{a.wholesaleOrders}</dd>
                    {a.reviewedAt && (
                      <>
                        <dt className="col-sm-4">Reviewed</dt>
                        <dd className="col-sm-8">
                          {formatDate(a.reviewedAt, true)}{a.reviewedBy ? ` by ${a.reviewedBy}` : ''}
                          {a.reviewNotes && <span className="d-block">“{a.reviewNotes}”</span>}
                        </dd>
                      </>
                    )}
                  </dl>
                  <div className="mt-auto d-flex flex-wrap gap-2">
                    {DECISIONS[a.status].map((d) => (
                      <button key={d.to} type="button" className={`btn btn-sm ${d.tone}`} onClick={() => setReview({ app: a, to: d.to, label: d.label })}>
                        {d.label}
                      </button>
                    ))}
                  </div>
                </article>
              </div>
            ))}
          </div>
          <Pagination page={data.meta.page} totalPages={data.meta.totalPages} onPage={setPage} />
        </>
      )}

      {review && (
        <ReviewModal
          key={`${review.app.userId}-${review.to}`}
          {...review}
          onClose={() => setReview(null)}
          onDone={() => {
            setReview(null);
            void reload();
          }}
        />
      )}
    </>
  );
}

function ReviewModal({ app, to, label, onClose, onDone }: { app: Application; to: AppStatus; label: string; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      await api.patch(`/wholesale/applications/${app.userId}`, { status: to, notes: notes.trim() || null });
      toast(`${app.businessName} is now ${to}.`);
      onDone();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const explain: Record<AppStatus, string> = {
    approved: 'They will see wholesale prices and minimums. Their cart is cleared so retail and wholesale lines are not mixed.',
    rejected: 'They keep their account but continue to buy at retail prices.',
    suspended: 'They lose wholesale pricing until reinstated. Their cart is cleared.',
    pending: '',
  };

  return (
    <Modal
      open
      title={`${label} ${app.businessName}`}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className={`btn ${to === 'approved' ? 'btn-primary' : 'btn-danger'}`} onClick={() => submit()} disabled={busy}>
            {busy ? 'Saving…' : label}
          </button>
        </>
      }
    >
      <form onSubmit={submit} noValidate>
        <p>{explain[to]}</p>
        {err && <div className="alert alert-danger py-2 small" role="alert">{err}</div>}
        <Field label="Note (optional)" htmlFor="review-notes" hint="Saved with the account; visible to the applicant.">
          <textarea id="review-notes" className="form-control" rows={3} maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
      </form>
    </Modal>
  );
}
