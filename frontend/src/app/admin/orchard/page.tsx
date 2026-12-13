'use client';

import { useState, type FormEvent } from 'react';
import { AdminPageHead, Can, StatCard } from '@/components/admin/AdminShell';
import { Modal } from '@/components/admin/Modal';
import { EmptyState, ErrorAlert, Field, Loading, Pagination } from '@/components/common/Feedback';
import { Icon } from '@/components/common/Icon';
import { useToast } from '@/components/common/Toast';
import { useApi } from '@/hooks/useApi';
import { ApiError, api, errorMessage } from '@/lib/api/client';
import { formatDate, formatNumber, formatPrice, formatQty } from '@/lib/utils/format';
import type { PageMeta, Paged, Product } from '@/types';
import { todayIso, type HarvestRecord } from '@/types/admin-catalog';

interface HarvestList {
  data: HarvestRecord[];
  summary: { grade: string; quantity: number }[];
  meta: PageMeta;
}

interface Form {
  productId: string;
  orchardBlock: string;
  harvestDate: string;
  quantity: string;
  grade: string;
  qualityNotes: string;
  brixLevel: string;
  productionCost: string;
}

const blank = (): Form => ({
  productId: '',
  orchardBlock: '',
  harvestDate: todayIso(),
  quantity: '',
  grade: '',
  qualityNotes: '',
  brixLevel: '',
  productionCost: '',
});

export default function OrchardHarvestsPage() {
  const toast = useToast();
  const [productId, setProductId] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<Form>(blank);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});

  const products = useApi<Paged<Product>>('/admin/products', { source: 'orchard', status: 'all', limit: 100, sort: 'name_asc' });
  const { data, error, loading, reload } = useApi<HarvestList>('/orchard/harvests', { productId, page, limit: 20 });
  const orchardProducts = products.data?.data ?? [];
  const selected = orchardProducts.find((p) => String(p.id) === form.productId);
  const knownGrades = [...new Set([...(data?.summary.map((s) => s.grade) ?? []), ...orchardProducts.map((p) => p.grade).filter((g): g is string => !!g)])];

  const set = (k: keyof Form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  function openForm() {
    setForm(blank());
    setFormError(null);
    setFe({});
    setOpen(true);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setFormError(null);
    setFe({});
    const opt = (v: string) => (v.trim() === '' ? null : Number(v));
    try {
      await api.post('/orchard/harvests', {
        productId: form.productId ? Number(form.productId) : undefined,
        orchardBlock: form.orchardBlock.trim(),
        harvestDate: form.harvestDate,
        quantity: form.quantity.trim() === '' ? undefined : Number(form.quantity),
        grade: form.grade.trim(),
        qualityNotes: form.qualityNotes.trim() || null,
        brixLevel: opt(form.brixLevel),
        productionCost: opt(form.productionCost),
      });
      toast(`Harvest recorded. ${selected ? formatQty(Number(form.quantity), selected.unit) : 'Stock'} added to inventory.`);
      setOpen(false);
      setPage(1);
      await reload();
    } catch (err) {
      setFormError(errorMessage(err));
      if (err instanceof ApiError) setFe(err.fieldErrors);
    } finally {
      setSaving(false);
    }
  }

  const input = (k: keyof Form, extra: Record<string, unknown> = {}) => ({
    id: `hv-${k}`,
    className: `form-control ${fe[k] ? 'is-invalid' : ''}`,
    value: form[k],
    onChange: (e: { target: { value: string } }) => set(k, e.target.value),
    ...extra,
  });

  return (
    <>
      <AdminPageHead
        title="Orchard harvests"
        description="Each harvest adds a new stock batch for the orchard product."
        actions={
          <Can any={['orchard.manage']}>
            <button type="button" className="btn btn-primary" onClick={openForm}>
              <Icon name="plus" size={18} /> Record harvest
            </button>
          </Can>
        }
      />

      {data && data.summary.length > 0 && (
        <>
          <h2 className="h6 text-muted-fb">Harvested in the last 12 months, by grade</h2>
          <div className="row g-3 mb-4">
            {data.summary.map((s) => (
              <div className="col-6 col-md-3" key={s.grade}>
                <StatCard label={s.grade} value={formatNumber(s.quantity, 1)} sub="Total quantity (all units)" />
              </div>
            ))}
          </div>
        </>
      )}

      <div className="fb-filters">
        <select
          className="form-select w-auto"
          aria-label="Product"
          value={productId}
          onChange={(e) => {
            setProductId(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All orchard products</option>
          {orchardProducts.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </div>

      {error ? (
        <ErrorAlert message={error} onRetry={reload} />
      ) : loading && !data ? (
        <Loading label="Loading harvests…" />
      ) : !data || data.data.length === 0 ? (
        <EmptyState title={productId ? 'No harvests for this product' : 'No harvests recorded yet'}>Record a harvest to add orchard fruit to stock.</EmptyState>
      ) : (
        <>
          <div className="table-responsive fb-table">
            <table className="table align-middle">
              <thead>
                <tr>
                  <th scope="col">Harvest</th>
                  <th scope="col">Product</th>
                  <th scope="col">Block</th>
                  <th scope="col" className="num">Quantity</th>
                  <th scope="col">Grade</th>
                  <th scope="col" className="num">Brix</th>
                  <th scope="col" className="num">Cost</th>
                  <th scope="col">Batch</th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((h) => (
                  <tr key={h.id}>
                    <td>
                      <div className="fw-semibold text-nowrap">{formatDate(h.harvestDate)}</div>
                      <div className="small text-muted-fb">{h.harvestCode}</div>
                    </td>
                    <td>
                      {h.productName}
                      {h.qualityNotes && <div className="small text-muted-fb">{h.qualityNotes}</div>}
                    </td>
                    <td className="small">{h.orchardBlock}</td>
                    <td className="num fw-semibold">{formatQty(h.quantity, h.unit)}</td>
                    <td>{h.grade}</td>
                    <td className="num">{h.brixLevel ?? '—'}</td>
                    <td className="num">{formatPrice(h.productionCost)}</td>
                    <td className="small">
                      {h.batchCode ?? '—'}
                      {h.batchRemaining != null && <div className="text-muted-fb">{formatQty(h.batchRemaining, h.unit)} left</div>}
                      {h.recordedBy && <div className="text-muted-fb">By {h.recordedBy}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.meta.page} totalPages={data.meta.totalPages} onPage={setPage} />
        </>
      )}

      <Modal
        open={open}
        title="Record harvest"
        size="lg"
        onClose={() => !saving && setOpen(false)}
        footer={
          <>
            <button type="button" className="btn btn-outline-secondary" onClick={() => setOpen(false)} disabled={saving}>
              Cancel
            </button>
            <button type="submit" form="harvest-form" className="btn btn-primary" disabled={saving}>
              {saving && <span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />}
              Record and add to stock
            </button>
          </>
        }
      >
        <form id="harvest-form" onSubmit={submit} noValidate>
          {formError && <ErrorAlert message={formError} />}
          <div className="row g-3">
            <div className="col-md-6">
              <Field label="Product" htmlFor="hv-productId" error={fe.productId} hint="Own-orchard products only" className="">
                <select id="hv-productId" className={`form-select ${fe.productId ? 'is-invalid' : ''}`} value={form.productId} onChange={(e) => set('productId', e.target.value)} required>
                  <option value="">{products.loading ? 'Loading products…' : 'Choose a product'}</option>
                  {orchardProducts.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.unit})
                    </option>
                  ))}
                </select>
              </Field>
              {products.error && <div className="small text-danger mt-1">Could not load products. {products.error}</div>}
            </div>
            <div className="col-md-6">
              <Field label="Harvest date" htmlFor="hv-harvestDate" error={fe.harvestDate} className="">
                <input {...input('harvestDate', { type: 'date', max: todayIso(), required: true })} />
              </Field>
            </div>
            <div className="col-md-6">
              <Field label="Orchard block or plot" htmlFor="hv-orchardBlock" error={fe.orchardBlock} hint="For example, Block A, Upper Terrace" className="">
                <input {...input('orchardBlock', { maxLength: 60, required: true })} />
              </Field>
            </div>
            <div className="col-md-6">
              <Field label={`Quantity${selected ? ` (${selected.unit})` : ''}`} htmlFor="hv-quantity" error={fe.quantity} className="">
                <input {...input('quantity', { type: 'number', min: 0, step: 'any', inputMode: 'decimal', required: true })} />
              </Field>
            </div>
            <div className="col-md-6">
              <Field label="Grade" htmlFor="hv-grade" error={fe.grade} className="">
                <input {...input('grade', { maxLength: 40, required: true, list: 'hv-grades' })} />
                <datalist id="hv-grades">
                  {knownGrades.map((g) => (
                    <option key={g} value={g} />
                  ))}
                </datalist>
              </Field>
            </div>
            <div className="col-6 col-md-3">
              <Field label="Brix (optional)" htmlFor="hv-brixLevel" error={fe.brixLevel} hint="Sugar, 0–40" className="">
                <input {...input('brixLevel', { type: 'number', min: 0, max: 40, step: '0.1', inputMode: 'decimal' })} />
              </Field>
            </div>
            <div className="col-6 col-md-3">
              <Field label="Production cost (₹)" htmlFor="hv-productionCost" error={fe.productionCost} hint="Optional, whole harvest" className="">
                <input {...input('productionCost', { type: 'number', min: 0, step: '0.01', inputMode: 'decimal' })} />
              </Field>
            </div>
            <div className="col-12">
              <Field label="Quality notes (optional)" htmlFor="hv-qualityNotes" error={fe.qualityNotes} className="">
                <textarea {...input('qualityNotes', { rows: 2, maxLength: 500 })} />
              </Field>
            </div>
          </div>
        </form>
      </Modal>
    </>
  );
}
