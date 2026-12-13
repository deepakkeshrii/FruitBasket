'use client';

import { useState, type FormEvent } from 'react';
import { AdminPageHead } from '@/components/admin/AdminShell';
import { Modal } from '@/components/admin/Modal';
import { EmptyState, ErrorAlert, Field, Loading, Pagination } from '@/components/common/Feedback';
import { Icon } from '@/components/common/Icon';
import { useToast } from '@/components/common/Toast';
import { useApi } from '@/hooks/useApi';
import { api, ApiError, errorMessage } from '@/lib/api/client';
import { formatDate, formatPrice, humanize } from '@/lib/utils/format';
import type { Paged } from '@/types';

const CATEGORIES = ['orchard', 'transport', 'packaging', 'salaries', 'utilities', 'marketing', 'maintenance', 'other'] as const;

interface Expense {
  id: number;
  expenseDate: string;
  category: string;
  amount: number;
  description: string;
  reference: string | null;
  recordedBy: string | null;
  createdAt: string;
}

type ExpenseList = Paged<Expense> & { totalAmount: number };

const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export default function ExpensesPage() {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi<ExpenseList>('/expenses', { from, to, category, page, limit: 20 });
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Expense | null>(null);
  const filtered = !!(from || to || category);

  return (
    <>
      <AdminPageHead
        title="Expenses"
        description="Running costs outside purchase orders: transport, packaging, salaries and so on."
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
            <Icon name="plus" size={18} /> Add expense
          </button>
        }
      />
      <div className="fb-filters">
        <select className="form-select" aria-label="Category" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }}>
          <option value="">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>{humanize(c)}</option>
          ))}
        </select>
        <div className="d-flex align-items-center gap-1">
          <label htmlFor="exp-from" className="small text-muted-fb">From</label>
          <input id="exp-from" type="date" className="form-control" value={from} max={to || undefined} onChange={(e) => { setFrom(e.target.value); setPage(1); }} />
        </div>
        <div className="d-flex align-items-center gap-1">
          <label htmlFor="exp-to" className="small text-muted-fb">To</label>
          <input id="exp-to" type="date" className="form-control" value={to} min={from || undefined} onChange={(e) => { setTo(e.target.value); setPage(1); }} />
        </div>
        {filtered && (
          <button type="button" className="btn btn-link" onClick={() => { setFrom(''); setTo(''); setCategory(''); setPage(1); }}>
            Clear filters
          </button>
        )}
      </div>

      {error && <ErrorAlert message={error} onRetry={reload} />}
      {loading && !data && <Loading label="Loading expenses…" />}
      {data && data.data.length === 0 && (
        <div className="fb-panel">
          <EmptyState title={filtered ? 'No expenses match' : 'No expenses recorded'}>
            {filtered ? 'Try a different date range or category.' : 'Record your first expense with the Add expense button.'}
          </EmptyState>
        </div>
      )}
      {data && data.data.length > 0 && (
        <>
          <p className="mb-2">
            <strong>{formatPrice(data.totalAmount)}</strong>{' '}
            <span className="text-muted-fb">across {data.meta.total} {data.meta.total === 1 ? 'expense' : 'expenses'}{filtered ? ' matching these filters' : ''}</span>
          </p>
          <div className="fb-table table-responsive">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Category</th>
                  <th>Description</th>
                  <th>Reference</th>
                  <th>Recorded by</th>
                  <th className="num">Amount</th>
                  <th><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((e) => (
                  <tr key={e.id}>
                    <td className="text-nowrap">{formatDate(e.expenseDate)}</td>
                    <td>{humanize(e.category)}</td>
                    <td>{e.description}</td>
                    <td className="small">{e.reference ?? '—'}</td>
                    <td className="small">{e.recordedBy ?? '—'}</td>
                    <td className="num">{formatPrice(e.amount)}</td>
                    <td className="text-end">
                      <button type="button" className="btn btn-sm btn-outline-danger" aria-label={`Delete expense: ${e.description}`} onClick={() => setDeleting(e)}>
                        <Icon name="trash" size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.meta.page} totalPages={data.meta.totalPages} onPage={setPage} />
        </>
      )}

      {adding && (
        <AddExpenseModal
          onClose={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            setPage(1);
            void reload();
          }}
        />
      )}
      {deleting && (
        <DeleteExpenseModal
          expense={deleting}
          onClose={() => setDeleting(null)}
          onDone={() => {
            setDeleting(null);
            void reload();
          }}
        />
      )}
    </>
  );
}

function AddExpenseModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState({ expenseDate: localToday(), category: '', amount: '', description: '', reference: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const validate = () => {
    const e: Record<string, string> = {};
    if (!form.expenseDate) e.expenseDate = 'Choose a date.';
    if (!form.category) e.category = 'Choose a category.';
    if (!form.amount || Number(form.amount) <= 0) e.amount = 'Enter an amount greater than zero.';
    if (form.description.trim().length < 3) e.description = 'Describe the expense in at least 3 characters.';
    return e;
  };

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    const v = validate();
    setErrors(v);
    if (Object.keys(v).length) return;
    setBusy(true);
    setErr(null);
    try {
      await api.post('/expenses', {
        expenseDate: form.expenseDate,
        category: form.category,
        amount: Number(form.amount),
        description: form.description.trim(),
        reference: form.reference.trim() || null,
      });
      toast('Expense recorded.');
      onDone();
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fieldErrors).length) setErrors(e.fieldErrors);
      else setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const inv = (k: string) => (errors[k] ? 'is-invalid' : '');
  return (
    <Modal
      open
      title="Add expense"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" form="expense-form" className="btn btn-primary" disabled={busy}>
            {busy ? 'Saving…' : 'Save expense'}
          </button>
        </>
      }
    >
      <form id="expense-form" onSubmit={submit} noValidate>
        {err && <div className="alert alert-danger py-2 small" role="alert">{err}</div>}
        <div className="row g-2">
          <div className="col-sm-6">
            <Field label="Date" htmlFor="exp-date" error={errors.expenseDate}>
              <input id="exp-date" type="date" className={`form-control ${inv('expenseDate')}`} value={form.expenseDate} max={localToday()} onChange={set('expenseDate')} />
            </Field>
          </div>
          <div className="col-sm-6">
            <Field label="Amount (₹)" htmlFor="exp-amount" error={errors.amount}>
              <input id="exp-amount" type="number" inputMode="decimal" min={0.01} step="0.01" className={`form-control ${inv('amount')}`} value={form.amount} onChange={set('amount')} />
            </Field>
          </div>
        </div>
        <Field label="Category" htmlFor="exp-category" error={errors.category}>
          <select id="exp-category" className={`form-select ${inv('category')}`} value={form.category} onChange={set('category')}>
            <option value="">Choose a category</option>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{humanize(c)}</option>
            ))}
          </select>
        </Field>
        <Field label="Description" htmlFor="exp-desc" error={errors.description}>
          <input id="exp-desc" className={`form-control ${inv('description')}`} maxLength={300} value={form.description} onChange={set('description')} />
        </Field>
        <Field label="Reference (optional)" htmlFor="exp-ref" hint="Bill or receipt number." error={errors.reference}>
          <input id="exp-ref" className="form-control" maxLength={100} value={form.reference} onChange={set('reference')} />
        </Field>
      </form>
    </Modal>
  );
}

function DeleteExpenseModal({ expense, onClose, onDone }: { expense: Expense; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const del = async () => {
    setBusy(true);
    setErr(null);
    try {
      await api.delete(`/expenses/${expense.id}`);
      toast('Expense deleted.');
      onDone();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      title="Delete this expense?"
      size="sm"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline-secondary" onClick={onClose}>Keep</button>
          <button type="button" className="btn btn-danger" onClick={del} disabled={busy}>{busy ? 'Deleting…' : 'Delete'}</button>
        </>
      }
    >
      {err && <div className="alert alert-danger py-2 small" role="alert">{err}</div>}
      <p className="mb-0">
        {expense.description} · {formatPrice(expense.amount)} on {formatDate(expense.expenseDate)}. The deletion is recorded in the audit log.
      </p>
    </Modal>
  );
}
