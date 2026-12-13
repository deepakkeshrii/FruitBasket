/** Read-only star rating with fractional fill. Screen readers get "4.5 out of 5 stars". */
export function RatingStars({ value, size = 16, label }: { value: number; size?: number; label?: string }) {
  const pct = Math.max(0, Math.min(5, value)) * 20;
  return (
    <span className="fb-stars" role="img" aria-label={label ?? `${value.toFixed(1)} out of 5 stars`} style={{ fontSize: size }}>
      <span aria-hidden="true">★★★★★</span>
      <span className="fill" aria-hidden="true" style={{ width: `${pct}%` }}>
        ★★★★★
      </span>
    </span>
  );
}

/** Stars plus the review count, e.g. "★★★★☆ 4.6 (23)". Renders nothing when there are no reviews yet. */
export function RatingSummary({ average, count, href, size = 15 }: { average: number; count: number; href?: string; size?: number }) {
  if (!count) return null;
  const text = (
    <>
      <RatingStars value={average} size={size} />
      <span>
        {average.toFixed(1)} <span aria-hidden="true">({count})</span>
        <span className="visually-hidden">, {count} {count === 1 ? 'review' : 'reviews'}</span>
      </span>
    </>
  );
  return href ? (
    <a href={href} className="fb-rating-row text-decoration-none">
      {text}
    </a>
  ) : (
    <span className="fb-rating-row">{text}</span>
  );
}
