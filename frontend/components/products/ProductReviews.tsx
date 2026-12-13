'use client';

import Link from 'next/link';
import { Fragment, useCallback, useEffect, useState, type FormEvent } from 'react';
import { ErrorAlert, Field, Loading, StatusBadge } from '@/components/common/Feedback';
import { RatingStars } from '@/components/common/RatingStars';
import { useToast } from '@/components/common/Toast';
import { useAuth } from '@/features/auth/AuthProvider';
import { useRealtime } from '@/features/realtime/RealtimeProvider';
import { api, ApiError, errorMessage } from '@/lib/api/client';
import { formatDate } from '@/lib/utils/format';
import type { MyReview, Paged, PublicReview, ReviewEligibility, ReviewSummary } from '@/types';

type Sort = 'recent' | 'highest' | 'lowest';
type Listing = Paged<PublicReview> & { summary: ReviewSummary };

const STATUS_COPY: Record<MyReview['status'], string> = {
  pending: 'Awaiting approval',
  approved: 'Published',
  rejected: 'Not published',
};

function ReviewForm({ slug, existing, onDone, onCancel }: { slug: string; existing: MyReview | null; onDone: () => void; onCancel?: () => void }) {
  const toast = useToast();
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [title, setTitle] = useState(existing?.title ?? '');
  const [body, setBody] = useState(existing?.body ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!rating) {
      setErrors({ rating: 'Choose a star rating.' });
      return;
    }
    setBusy(true);
    setErrors({});
    try {
      const payload = { rating, title: title.trim() || null, body: body.trim() || null };
      const res = existing
        ? await api.put<{ data: ReviewEligibility }>(`/reviews/${existing.id}`, payload)
        : await api.post<{ data: ReviewEligibility }>(`/products/${slug}/reviews`, payload);
      toast(res.data.review?.status === 'approved' ? 'Thank you, your review is published.' : 'Thank you. Your review will appear once our team has checked it.');
      onDone();
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else setErrors({ form: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="fb-panel mb-4">
      <h3 className="h5 mb-3">{existing ? 'Edit your review' : 'Write a review'}</h3>
      {errors.form && <div className="alert alert-danger" role="alert">{errors.form}</div>}
      <fieldset className="mb-3">
        <legend className="form-label fs-6">Your rating</legend>
        <div className="fb-star-input" role="radiogroup" aria-label="Your rating">
          {[5, 4, 3, 2, 1].map((n) => (
            <Fragment key={n}>
              <input id={`rate-${n}`} type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} />
              <label htmlFor={`rate-${n}`} title={`${n} ${n === 1 ? 'star' : 'stars'}`}>
                <span aria-hidden="true">★</span>
                <span className="visually-hidden">{n} {n === 1 ? 'star' : 'stars'}</span>
              </label>
            </Fragment>
          ))}
        </div>
        {errors.rating && <div className="invalid-feedback d-block">{errors.rating}</div>}
      </fieldset>
      <Field label="Headline (optional)" htmlFor="rv-title" error={errors.title}>
        <input id="rv-title" className={`form-control ${errors.title ? 'is-invalid' : ''}`} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Sum it up in a few words" />
      </Field>
      <Field label="Your review (optional)" htmlFor="rv-body" error={errors.body} hint="What was the fruit like? Freshness, taste, size, packing. Please do not include personal details.">
        <textarea id="rv-body" className={`form-control ${errors.body ? 'is-invalid' : ''}`} rows={4} maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} />
      </Field>
      <div className="d-flex gap-2">
        <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : existing ? 'Save changes' : 'Submit review'}</button>
        {onCancel && <button type="button" className="btn btn-outline-secondary" onClick={onCancel} disabled={busy}>Cancel</button>}
      </div>
      <p className="small text-muted-fb mt-3 mb-0">Reviews are checked by our team before they appear. Only customers who received this product can review it.</p>
    </form>
  );
}

function MyReviewCard({ review, onEdit, onDelete }: { review: MyReview; onEdit: () => void; onDelete: () => void }) {
  return (
    <div className="fb-panel fb-panel-cream mb-4">
      <div className="d-flex flex-wrap justify-content-between gap-2 mb-2">
        <h3 className="h6 mb-0">Your review</h3>
        <StatusBadge status={review.status} label={STATUS_COPY[review.status]} />
      </div>
      <RatingStars value={review.rating} size={18} />
      {review.title && <div className="fw-semibold mt-1">{review.title}</div>}
      {review.body && <p className="mb-2 mt-1">{review.body}</p>}
      {review.status === 'pending' && <p className="small text-muted-fb mb-2">Our team will check it shortly. You can still edit it.</p>}
      {review.status === 'rejected' && (
        <p className="small text-danger mb-2">
          This review was not published{review.moderationNote ? `: ${review.moderationNote}` : '.'} You can edit it and send it again.
        </p>
      )}
      {review.reply && (
        <div className="reply small mb-2 fb-review">
          <strong>Reply from FruitBasket:</strong> {review.reply.text}
        </div>
      )}
      <div className="d-flex gap-3">
        <button type="button" className="btn btn-link btn-sm p-0" onClick={onEdit}>Edit</button>
        <button type="button" className="btn btn-link btn-sm p-0 text-danger" onClick={onDelete}>Delete</button>
      </div>
    </div>
  );
}

export function ProductReviews({ slug, productName, initialSummary }: { slug: string; productName: string; initialSummary: ReviewSummary }) {
  const { user, loading: authLoading } = useAuth();
  const toast = useToast();
  const [sort, setSort] = useState<Sort>('recent');
  const [rating, setRating] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<PublicReview[]>([]);
  const [summary, setSummary] = useState<ReviewSummary>(initialSummary);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mine, setMine] = useState<ReviewEligibility | null>(null);
  const [editing, setEditing] = useState(false);

  const load = useCallback(
    async (nextPage: number, replace: boolean) => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.get<Listing>(`/products/${slug}/reviews`, { page: nextPage, limit: 8, sort, rating });
        setItems((prev) => (replace ? res.data : [...prev, ...res.data]));
        setSummary(res.summary);
        setTotalPages(res.meta.totalPages);
        setPage(nextPage);
      } catch (e) {
        setError(errorMessage(e));
      } finally {
        setLoading(false);
      }
    },
    [slug, sort, rating],
  );

  const loadMine = useCallback(async () => {
    if (!user) return setMine(null);
    try {
      setMine((await api.get<{ data: ReviewEligibility }>(`/products/${slug}/reviews/mine`)).data);
    } catch {
      setMine(null);
    }
  }, [slug, user]);

  useEffect(() => {
    void load(1, true);
  }, [load]);
  useEffect(() => {
    if (!authLoading) void loadMine();
  }, [authLoading, loadMine]);

  // A moderator approved, rejected or answered a review: refresh both the list and my own state.
  useRealtime(['review.moderated'], () => {
    void load(1, true);
    void loadMine();
  });

  const refreshAll = () => {
    setEditing(false);
    void load(1, true);
    void loadMine();
  };

  async function remove() {
    if (!mine?.review || !window.confirm('Delete your review? This cannot be undone.')) return;
    try {
      await api.delete(`/reviews/${mine.review.id}`);
      toast('Your review was deleted.');
      refreshAll();
    } catch (e) {
      toast(errorMessage(e), 'danger');
    }
  }

  const total = summary.count;
  return (
    <section id="reviews" className="mt-5" aria-labelledby="reviews-h">
      <h2 id="reviews-h" className="h3 mb-3">Customer reviews</h2>
      <div className="row g-4">
        <div className="col-lg-4">
          <div className="fb-panel">
            {total > 0 ? (
              <>
                <div className="d-flex align-items-center gap-3 mb-3">
                  <div className="display-5 fw-bold lh-1">{summary.average.toFixed(1)}</div>
                  <div>
                    <RatingStars value={summary.average} size={20} />
                    <div className="small text-muted-fb">{total} {total === 1 ? 'review' : 'reviews'}</div>
                  </div>
                </div>
                <div role="group" aria-label="Filter reviews by rating">
                  {[5, 4, 3, 2, 1].map((n) => {
                    const count = summary.distribution[String(n)] ?? 0;
                    return (
                      <button key={n} type="button" className={`fb-rating-bar ${rating === n ? 'is-active' : ''}`} aria-pressed={rating === n} onClick={() => setRating(rating === n ? null : n)}>
                        <span>{n} star{n === 1 ? '' : 's'}</span>
                        <span className="track"><span style={{ width: `${total ? (count / total) * 100 : 0}%` }} /></span>
                        <span className="text-end">{count}</span>
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <p className="mb-0 text-muted-fb">No reviews yet. Be the first to share what {productName} was like.</p>
            )}
          </div>
        </div>

        <div className="col-lg-8">
          {/* What this visitor can do */}
          {!authLoading && !user && (
            <p className="mb-4">
              <Link href={`/login?next=${encodeURIComponent(`/products/${slug}`)}`}>Log in</Link> to review this product if you have bought it.
            </p>
          )}
          {user && mine && !mine.eligible && <p className="text-muted-fb mb-4">{mine.reason}</p>}
          {user && mine?.eligible && !mine.review && <ReviewForm slug={slug} existing={null} onDone={refreshAll} />}
          {user && mine?.review && !editing && <MyReviewCard review={mine.review} onEdit={() => setEditing(true)} onDelete={remove} />}
          {user && mine?.review && editing && <ReviewForm slug={slug} existing={mine.review} onDone={refreshAll} onCancel={() => setEditing(false)} />}

          {total > 0 && (
            <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-1">
              <div className="small text-muted-fb">
                {rating ? `Showing ${rating}-star reviews` : 'All reviews'}
                {rating && <button type="button" className="btn btn-link btn-sm py-0" onClick={() => setRating(null)}>Show all</button>}
              </div>
              <div className="d-flex align-items-center gap-2">
                <label htmlFor="rv-sort" className="small text-muted-fb">Sort by</label>
                <select id="rv-sort" className="form-select form-select-sm w-auto" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                  <option value="recent">Newest</option>
                  <option value="highest">Highest rated</option>
                  <option value="lowest">Lowest rated</option>
                </select>
              </div>
            </div>
          )}

          {error && <ErrorAlert message={error} onRetry={() => load(1, true)} />}
          {loading && !items.length && <Loading label="Loading reviews…" />}
          <div aria-live="polite">
            {items.map((r) => (
              <article key={r.id} className="fb-review">
                <div className="d-flex flex-wrap align-items-center gap-2">
                  <RatingStars value={r.rating} />
                  {r.title && <strong>{r.title}</strong>}
                </div>
                {r.body && <p className="mt-2 mb-1">{r.body}</p>}
                <div className="small text-muted-fb">
                  {r.reviewerName} · Verified purchase · {formatDate(r.createdAt)}
                  {r.isMine && <span className="ms-1">(you)</span>}
                </div>
                {r.reply && (
                  <div className="reply">
                    <strong>Reply from FruitBasket:</strong> {r.reply.text}
                  </div>
                )}
              </article>
            ))}
          </div>
          {!loading && total > 0 && !items.length && !error && <p className="text-muted-fb">No reviews match this filter.</p>}
          {page < totalPages && (
            <button type="button" className="btn btn-outline-primary mt-3" onClick={() => load(page + 1, false)} disabled={loading}>
              {loading ? 'Loading…' : 'Show more reviews'}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
