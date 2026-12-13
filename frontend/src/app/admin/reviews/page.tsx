'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { AdminPageHead } from '@/components/admin/AdminShell';
import { Modal } from '@/components/admin/Modal';
import { EmptyState, ErrorAlert, Field, Loading, Pagination, StatusBadge } from '@/components/common/Feedback';
import { RatingStars } from '@/components/common/RatingStars';
import { useToast } from '@/components/common/Toast';
import { useRealtime } from '@/features/realtime/RealtimeProvider';
import { useApi, useDebounced } from '@/hooks/useApi';
import { api, errorMessage } from '@/lib/api/client';
import { formatDate } from '@/lib/utils/format';
import type { MyReview, Paged, ReviewStatus } from '@/types';

interface AdminReview extends MyReview {
  product: { id: number; name: string; slug: string };
  reviewer: { id: number; name: string };
  orderNumber: string;
}
type Listing = Paged<AdminReview> & { counts: Record<string, number> };

const TABS: { value: ReviewStatus | ''; label: string }[] = [
  { value: 'pending', label: 'Waiting for approval' },
  { value: 'approved', label: 'Published' },
  { value: 'rejected', label: 'Not published' },
  { value: '', label: 'All' },
];

export default function ReviewsPage() {
  const toast = useToast();
  const [status, setStatus] = useState<ReviewStatus | ''>('pending');
  const [search, setSearch] = useState('');
  const q = useDebounced(search);
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi<Listing>('/admin/reviews', { status, search: q, page, limit: 15 });
  const [rejecting, setRejecting] = useState<AdminReview | null>(null);
  const [replying, setReplying] = useState<AdminReview | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  useRealtime(['review.created', 'review.moderated'], () => void reload());

  async function approve(r: AdminReview) {
    try {
      await api.patch(`/admin/reviews/${r.id}`, { status: 'approved' });
      toast('Review published.');
      await reload();
    } catch (e) {
      toast(errorMessage(e), 'danger');
    }
  }

  async function reject(e: FormEvent) {
    e.preventDefault();
    if (!rejecting) return;
    setBusy(true);
    try {
      await api.patch(`/admin/reviews/${rejecting.id}`, { status: 'rejected', note: text.trim() || null });
      toast('Review hidden from the shop.');
      setRejecting(null);
      await reload();
    } catch (err) {
      toast(errorMessage(err), 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function reply(e: FormEvent) {
    e.preventDefault();
    if (!replying) return;
    setBusy(true);
    try {
      await api.put(`/admin/reviews/${replying.id}/reply`, { text: text.trim() || null });
      toast(text.trim() ? 'Reply saved.' : 'Reply removed.');
      setReplying(null);
      await reload();
    } catch (err) {
      toast(errorMessage(err), 'danger');
    } finally {
      setBusy(false);
    }
  }

  const count = (s: ReviewStatus | '') => (s ? data?.counts[s] : data ? Object.values(data.counts).reduce((a, b) => a + b, 0) : undefined);

  return (
    <>
      <AdminPageHead title="Reviews" description="Customers can only review fruit they have received. Approve good reviews, hide spam or abuse, and reply publicly." />
      <div className="fb-filters">
        <div className="btn-group flex-wrap" role="group" aria-label="Filter by status">
          {TABS.map((t) => (
            <button
              key={t.value}
              type="button"
              className={`btn btn-sm ${status === t.value ? 'btn-primary' : 'btn-outline-secondary'}`}
              aria-pressed={status === t.value}
              onClick={() => {
                setStatus(t.value);
                setPage(1);
              }}
            >
              {t.label}
              {count(t.value) !== undefined && <span className="ms-1 opacity-75">({count(t.value)})</span>}
            </button>
          ))}
        </div>
        <input className="form-control" style={{ maxWidth: 280 }} type="search" placeholder="Search product, customer or text" aria-label="Search reviews" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
      </div>

      {error && <ErrorAlert message={error} onRetry={reload} />}
      {loading && !data && <Loading label="Loading reviews…" />}
      {data && !data.data.length && (
        <div className="fb-panel">
          <EmptyState title={status === 'pending' ? 'Nothing to approve' : 'No reviews found'}>New reviews appear here as soon as customers send them.</EmptyState>
        </div>
      )}

      {data?.data.map((r) => (
        <article key={r.id} className="fb-panel mb-3">
          <div className="d-flex flex-wrap justify-content-between gap-2">
            <div>
              <RatingStars value={r.rating} size={18} /> <StatusBadge status={r.status} label={r.status === 'approved' ? 'Published' : r.status === 'pending' ? 'Waiting' : 'Not published'} />
              <div className="small mt-1">
                On <Link href={`/products/${r.product.slug}`} target="_blank">{r.product.name}</Link> by <strong>{r.reviewer.name}</strong> · order {r.orderNumber} · {formatDate(r.createdAt, true)}
              </div>
            </div>
            <div className="d-flex flex-wrap gap-2 align-items-start">
              {r.status !== 'approved' && <button type="button" className="btn btn-sm btn-primary" onClick={() => approve(r)}>Publish</button>}
              {r.status !== 'rejected' && <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => { setText(''); setRejecting(r); }}>Hide</button>}
              <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => { setText(r.reply?.text ?? ''); setReplying(r); }}>{r.reply ? 'Edit reply' : 'Reply'}</button>
            </div>
          </div>
          {r.title && <div className="fw-semibold mt-2">{r.title}</div>}
          {r.body ? <p className="mb-1 mt-1">{r.body}</p> : <p className="mb-1 mt-1 text-muted-fb">No written comment.</p>}
          {r.moderationNote && <p className="small text-muted-fb mb-1">Moderation note: {r.moderationNote}</p>}
          {r.reply && <div className="fb-review"><div className="reply"><strong>Our reply:</strong> {r.reply.text}</div></div>}
        </article>
      ))}
      {data && <Pagination page={data.meta.page} totalPages={data.meta.totalPages} onPage={setPage} />}

      <Modal
        open={!!rejecting}
        title="Hide this review?"
        onClose={() => !busy && setRejecting(null)}
        footer={
          <>
            <button type="button" className="btn btn-outline-secondary" onClick={() => setRejecting(null)} disabled={busy}>Cancel</button>
            <button type="submit" form="reject-form" className="btn btn-danger" disabled={busy}>{busy ? 'Saving…' : 'Hide review'}</button>
          </>
        }
      >
        <form id="reject-form" onSubmit={reject}>
          <p>It will not appear on the product page or count towards the rating. The customer can see the reason and edit their review.</p>
          <Field label="Reason (shown to the customer, optional)" htmlFor="rj-note" className="mb-0">
            <input id="rj-note" className="form-control" maxLength={300} value={text} onChange={(e) => setText(e.target.value)} placeholder="For example: contains personal details" />
          </Field>
        </form>
      </Modal>

      <Modal
        open={!!replying}
        title={`Reply to ${replying?.reviewer.name ?? ''}`}
        onClose={() => !busy && setReplying(null)}
        footer={
          <>
            <button type="button" className="btn btn-outline-secondary" onClick={() => setReplying(null)} disabled={busy}>Cancel</button>
            <button type="submit" form="reply-form" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save reply'}</button>
          </>
        }
      >
        <form id="reply-form" onSubmit={reply}>
          <p>Your reply is shown publicly under the review, as &ldquo;Reply from FruitBasket&rdquo;. Leave it empty to remove an existing reply.</p>
          <Field label="Reply" htmlFor="rp-text" className="mb-0">
            <textarea id="rp-text" className="form-control" rows={4} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
          </Field>
        </form>
      </Modal>
    </>
  );
}
