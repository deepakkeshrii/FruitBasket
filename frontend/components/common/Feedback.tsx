import Link from 'next/link';
import type { ReactNode } from 'react';
import { humanize, statusTone } from '@/lib/utils/format';

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return <span className={`fb-status is-${statusTone(status)}`}>{label ?? humanize(status)}</span>;
}

export function Loading({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="d-flex align-items-center gap-2 py-4 text-muted-fb" role="status">
      <span className="spinner-border spinner-border-sm text-success" aria-hidden="true" />
      {label}
    </div>
  );
}

export function ErrorAlert({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="alert alert-danger d-flex flex-wrap align-items-center justify-content-between gap-2" role="alert">
      <span>{message}</span>
      {onRetry && (
        <button type="button" className="btn btn-sm btn-outline-danger" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: { href: string; label: string } }) {
  return (
    <div className="fb-empty">
      <h2 className="h4">{title}</h2>
      {children && <p className="mb-3">{children}</p>}
      {action && (
        <Link href={action.href} className="btn btn-primary">
          {action.label}
        </Link>
      )}
    </div>
  );
}

export function Pagination({ page, totalPages, onPage }: { page: number; totalPages: number; onPage: (p: number) => void }) {
  if (totalPages <= 1) return null;
  const pages: number[] = [];
  for (let p = Math.max(1, page - 2); p <= Math.min(totalPages, page + 2); p++) pages.push(p);
  return (
    <nav aria-label="Pagination" className="mt-4">
      <ul className="pagination justify-content-center flex-wrap">
        <li className={`page-item ${page <= 1 ? 'disabled' : ''}`}>
          <button className="page-link" type="button" onClick={() => onPage(page - 1)} disabled={page <= 1}>
            Previous
          </button>
        </li>
        {pages.map((p) => (
          <li key={p} className={`page-item ${p === page ? 'active' : ''}`}>
            <button className="page-link" type="button" onClick={() => onPage(p)} aria-current={p === page ? 'page' : undefined}>
              {p}
            </button>
          </li>
        ))}
        <li className={`page-item ${page >= totalPages ? 'disabled' : ''}`}>
          <button className="page-link" type="button" onClick={() => onPage(page + 1)} disabled={page >= totalPages}>
            Next
          </button>
        </li>
      </ul>
    </nav>
  );
}

/** Form field wrapper showing a label, the control and an inline error. */
export function Field({ label, error, hint, htmlFor, children, className = 'mb-3' }: {
  label: string; error?: string; hint?: string; htmlFor: string; children: ReactNode; className?: string;
}) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="form-label">
        {label}
      </label>
      {children}
      {hint && !error && <div className="form-text">{hint}</div>}
      {error && (
        <div className="invalid-feedback d-block" id={`${htmlFor}-error`}>
          {error}
        </div>
      )}
    </div>
  );
}
