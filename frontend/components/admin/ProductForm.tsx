'use client';

import { useState, type FormEvent } from 'react';
import { ErrorAlert, Field } from '@/components/common/Feedback';
import { useApi } from '@/hooks/useApi';
import { ApiError, api, errorMessage } from '@/lib/api/client';
import type { Category, Product, SourceType, Unit } from '@/types';

const UNITS: { value: Unit; label: string }[] = [
  { value: 'kg', label: 'Kilogram (kg)' },
  { value: 'piece', label: 'Piece' },
  { value: 'dozen', label: 'Dozen' },
  { value: 'box', label: 'Box / pack' },
];

interface FormState {
  categoryId: string;
  sku: string;
  name: string;
  slug: string;
  shortDescription: string;
  description: string;
  sourceType: SourceType;
  origin: string;
  grade: string;
  qualityNotes: string;
  unit: Unit;
  unitLabel: string;
  price: string;
  compareAtPrice: string;
  minOrderQty: string;
  qtyStep: string;
  maxOrderQty: string;
  isActive: boolean;
  isFeatured: boolean;
  isSeasonal: boolean;
  lowStockThreshold: string;
}

const str = (v: number | string | null | undefined) => (v == null ? '' : String(v));

function initialState(p?: Product | null): FormState {
  return {
    categoryId: str(p?.category.id),
    sku: p?.sku ?? '',
    name: p?.name ?? '',
    slug: p?.slug ?? '',
    shortDescription: p?.shortDescription ?? '',
    description: p?.description ?? '',
    sourceType: p?.sourceType ?? 'orchard',
    origin: p?.origin ?? '',
    grade: p?.grade ?? '',
    qualityNotes: p?.qualityNotes ?? '',
    unit: p?.unit ?? 'kg',
    unitLabel: p?.unitLabel ?? '',
    price: str(p?.price),
    compareAtPrice: str(p?.compareAtPrice),
    minOrderQty: str(p?.minOrderQty ?? 1),
    qtyStep: str(p?.qtyStep ?? 1),
    maxOrderQty: str(p?.maxOrderQty),
    isActive: p?.isActive ?? true,
    isFeatured: p?.isFeatured ?? false,
    isSeasonal: p?.isSeasonal ?? false,
    lowStockThreshold: str(p?.stock.lowStockThreshold ?? (p ? '' : 10)),
  };
}

/** Create / edit form for a product. Fields match the backend productSchema exactly. */
export function ProductForm({ product, onSaved, onCancel }: { product?: Product | null; onSaved: (p: Product) => void; onCancel?: () => void }) {
  const [f, setF] = useState<FormState>(() => initialState(product));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const cats = useApi<{ data: Category[] }>('/categories', { includeInactive: true });

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setF((s) => ({ ...s, [k]: v }));
  const text = (k: keyof FormState) => ({
    id: `pf-${k}`,
    value: f[k] as string,
    onChange: (e: { target: { value: string } }) => set(k, e.target.value as never),
    className: `form-control ${fe[k] ? 'is-invalid' : ''}`,
    'aria-invalid': fe[k] ? true : undefined,
    'aria-describedby': fe[k] ? `pf-${k}-error` : undefined,
  });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setFe({});
    const num = (v: string) => (v.trim() === '' ? undefined : Number(v));
    const body = {
      categoryId: num(f.categoryId),
      sku: f.sku.trim(),
      name: f.name.trim(),
      ...(f.slug.trim() ? { slug: f.slug.trim().toLowerCase() } : {}),
      shortDescription: f.shortDescription.trim() || null,
      description: f.description.trim() || null,
      sourceType: f.sourceType,
      origin: f.origin.trim() || null,
      grade: f.grade.trim() || null,
      qualityNotes: f.qualityNotes.trim() || null,
      unit: f.unit,
      unitLabel: f.unitLabel.trim() || null,
      price: num(f.price),
      compareAtPrice: num(f.compareAtPrice) ?? null,
      minOrderQty: num(f.minOrderQty) ?? 1,
      qtyStep: num(f.qtyStep) ?? 1,
      maxOrderQty: num(f.maxOrderQty) ?? null,
      isActive: f.isActive,
      isFeatured: f.isFeatured,
      isSeasonal: f.isSeasonal,
      ...(num(f.lowStockThreshold) !== undefined ? { lowStockThreshold: num(f.lowStockThreshold) } : {}),
    };
    try {
      const res = product
        ? await api.put<{ data: Product }>(`/products/${product.id}`, body)
        : await api.post<{ data: Product }>('/products', body);
      onSaved(res.data);
    } catch (err) {
      setError(errorMessage(err));
      if (err instanceof ApiError) setFe(err.fieldErrors);
    } finally {
      setSaving(false);
    }
  }

  const categories = cats.data?.data ?? [];

  return (
    <form onSubmit={submit} noValidate>
      {error && <ErrorAlert message={error} />}
      <div className="row g-4">
        <div className="col-lg-8">
          <div className="fb-panel mb-4">
            <h2 className="h5 mb-3">Basics</h2>
            <div className="row g-3">
              <div className="col-md-8">
                <Field label="Product name" htmlFor="pf-name" error={fe.name} className="">
                  <input {...text('name')} required maxLength={150} />
                </Field>
              </div>
              <div className="col-md-4">
                <Field label="SKU" htmlFor="pf-sku" error={fe.sku} hint="Letters, digits, - and _" className="">
                  <input {...text('sku')} required maxLength={40} style={{ textTransform: 'uppercase' }} />
                </Field>
              </div>
              <div className="col-md-6">
                <Field label="URL slug (optional)" htmlFor="pf-slug" error={fe.slug} hint="Leave blank to generate from the name" className="">
                  <input {...text('slug')} maxLength={170} pattern="[a-z0-9-]*" />
                </Field>
              </div>
              <div className="col-md-6">
                <Field label="Category" htmlFor="pf-categoryId" error={fe.categoryId} className="">
                  <select
                    id="pf-categoryId"
                    className={`form-select ${fe.categoryId ? 'is-invalid' : ''}`}
                    value={f.categoryId}
                    onChange={(e) => set('categoryId', e.target.value)}
                    required
                    disabled={cats.loading}
                  >
                    <option value="">{cats.loading ? 'Loading categories…' : 'Choose a category'}</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.isActive ? '' : ' (inactive)'}
                      </option>
                    ))}
                  </select>
                </Field>
                {cats.error && <div className="small text-danger mt-1">Could not load categories. {cats.error}</div>}
              </div>
              <div className="col-12">
                <Field label="Short description" htmlFor="pf-shortDescription" error={fe.shortDescription} hint="Shown on product cards. Up to 300 characters." className="">
                  <input {...text('shortDescription')} maxLength={300} />
                </Field>
              </div>
              <div className="col-12">
                <Field label="Description" htmlFor="pf-description" error={fe.description} className="">
                  <textarea {...text('description')} rows={5} maxLength={5000} />
                </Field>
              </div>
            </div>
          </div>

          <div className="fb-panel mb-4">
            <h2 className="h5 mb-3">Source and quality</h2>
            <div className="row g-3">
              <div className="col-md-6">
                <Field
                  label="Source"
                  htmlFor="pf-sourceType"
                  error={fe.sourceType}
                  hint={f.sourceType === 'orchard' ? 'Stock comes from orchard harvests. Can be sold wholesale.' : 'Stock comes from purchase orders. Retail only.'}
                  className=""
                >
                  <select id="pf-sourceType" className="form-select" value={f.sourceType} onChange={(e) => set('sourceType', e.target.value as SourceType)}>
                    <option value="orchard">Own orchard</option>
                    <option value="procured">Procured from suppliers</option>
                  </select>
                </Field>
              </div>
              <div className="col-md-6">
                <Field label="Origin" htmlFor="pf-origin" error={fe.origin} hint="For example, Shimla, Himachal Pradesh" className="">
                  <input {...text('origin')} maxLength={120} />
                </Field>
              </div>
              <div className="col-md-6">
                <Field label="Grade" htmlFor="pf-grade" error={fe.grade} className="">
                  <input {...text('grade')} maxLength={40} />
                </Field>
              </div>
              <div className="col-md-6">
                <Field label="Quality notes" htmlFor="pf-qualityNotes" error={fe.qualityNotes} className="">
                  <input {...text('qualityNotes')} maxLength={500} />
                </Field>
              </div>
            </div>
          </div>
        </div>

        <div className="col-lg-4">
          <div className="fb-panel mb-4">
            <h2 className="h5 mb-3">Pricing</h2>
            <Field label="Selling price (₹)" htmlFor="pf-price" error={fe.price}>
              <input {...text('price')} type="number" inputMode="decimal" min={0} step="0.01" required />
            </Field>
            <Field label="Original price (₹, optional)" htmlFor="pf-compareAtPrice" error={fe.compareAtPrice} hint="Shown struck through. Must be higher than the selling price.">
              <input {...text('compareAtPrice')} type="number" inputMode="decimal" min={0} step="0.01" />
            </Field>
          </div>

          <div className="fb-panel mb-4">
            <h2 className="h5 mb-3">Selling unit</h2>
            <div className="row g-3">
              <div className="col-6 col-lg-12">
                <Field label="Unit" htmlFor="pf-unit" error={fe.unit} className="">
                  <select id="pf-unit" className="form-select" value={f.unit} onChange={(e) => set('unit', e.target.value as Unit)}>
                    {UNITS.map((u) => (
                      <option key={u.value} value={u.value}>
                        {u.label}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
              <div className="col-6 col-lg-12">
                <Field label="Unit label (optional)" htmlFor="pf-unitLabel" error={fe.unitLabel} hint="For example, Pack of 3" className="">
                  <input {...text('unitLabel')} maxLength={40} />
                </Field>
              </div>
              <div className="col-4">
                <Field label="Min qty" htmlFor="pf-minOrderQty" error={fe.minOrderQty} className="">
                  <input {...text('minOrderQty')} type="number" inputMode="decimal" min={0} step="any" />
                </Field>
              </div>
              <div className="col-4">
                <Field label="Step" htmlFor="pf-qtyStep" error={fe.qtyStep} className="">
                  <input {...text('qtyStep')} type="number" inputMode="decimal" min={0} step="any" />
                </Field>
              </div>
              <div className="col-4">
                <Field label="Max qty" htmlFor="pf-maxOrderQty" error={fe.maxOrderQty} className="">
                  <input {...text('maxOrderQty')} type="number" inputMode="decimal" min={0} step="any" placeholder="None" />
                </Field>
              </div>
              <div className="col-12">
                <Field label="Low-stock alert at" htmlFor="pf-lowStockThreshold" error={fe.lowStockThreshold} hint="Flag the product when stock falls to this level" className="">
                  <input {...text('lowStockThreshold')} type="number" inputMode="decimal" min={0} step="any" />
                </Field>
              </div>
            </div>
          </div>

          <div className="fb-panel mb-4">
            <h2 className="h5 mb-3">Visibility</h2>
            {(
              [
                ['isActive', 'Active (visible in the shop)'],
                ['isFeatured', 'Featured on the home page'],
                ['isSeasonal', 'Seasonal pick'],
              ] as const
            ).map(([k, label]) => (
              <div className="form-check form-switch mb-2" key={k}>
                <input className="form-check-input" type="checkbox" role="switch" id={`pf-${k}`} checked={f[k]} onChange={(e) => set(k, e.target.checked)} />
                <label className="form-check-label" htmlFor={`pf-${k}`}>
                  {label}
                </label>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="d-flex flex-wrap gap-2">
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving && <span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />}
          {product ? 'Save changes' : 'Create product'}
        </button>
        {onCancel && (
          <button type="button" className="btn btn-outline-secondary" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
