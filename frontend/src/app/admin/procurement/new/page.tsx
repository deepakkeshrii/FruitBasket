'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useRef, useState, type FormEvent } from 'react';
import { AdminPageHead } from '@/components/admin/AdminShell';
import { EmptyState, ErrorAlert, Field, Loading } from '@/components/common/Feedback';
import { Icon } from '@/components/common/Icon';
import { useToast } from '@/components/common/Toast';
import { useApi } from '@/hooks/useApi';
import { ApiError, api, errorMessage } from '@/lib/api/client';
import { formatPrice } from '@/lib/utils/format';
import type { Paged, Product } from '@/types';
import { todayIso, type PurchaseOrderDetail, type Supplier } from '@/types/admin-catalog';

interface Line {
  key: number;
  productId: string;
  quantity: string;
  unitCost: string;
  grade: string;
  qualityNotes: string;
  expiryDate: string;
}

export default function NewPurchaseOrderPage() {
  return (
    <Suspense fallback={<Loading />}>
      <NewPurchaseOrder />
    </Suspense>
  );
}

function NewPurchaseOrder() {
  const router = useRouter();
  const params = useSearchParams();
  const toast = useToast();
  const keyRef = useRef(1);
  const newLine = (): Line => ({ key: keyRef.current++, productId: '', quantity: '', unitCost: '', grade: '', qualityNotes: '', expiryDate: '' });

  const [supplierId, setSupplierId] = useState(params.get('supplierId') ?? '');
  const [orderDate, setOrderDate] = useState(todayIso());
  const [expectedDate, setExpectedDate] = useState('');
  const [notes, setNotes] = useState('');
  const [lines, setLines] = useState<Line[]>(() => [newLine()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});

  const suppliers = useApi<{ data: Supplier[] }>('/suppliers', { activeOnly: 'true' });
  const products = useApi<Paged<Product>>('/admin/products', { source: 'procured', status: 'all', limit: 100, sort: 'name_asc' });
  const productList = products.data?.data ?? [];
  const byId = new Map(productList.map((p) => [String(p.id), p]));

  const setLine = (key: number, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const lineTotal = (l: Line) => (Number(l.quantity) || 0) * (Number(l.unitCost) || 0);
  const total = lines.reduce((s, l) => s + lineTotal(l), 0);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setFe({});
    const num = (v: string) => (v.trim() === '' ? undefined : Number(v));
    try {
      const res = await api.post<{ data: PurchaseOrderDetail }>('/procurement/orders', {
        supplierId: num(supplierId),
        orderDate,
        expectedDate: expectedDate || null,
        notes: notes.trim() || null,
        items: lines.map((l) => ({
          productId: num(l.productId),
          quantity: num(l.quantity),
          unitCost: num(l.unitCost),
          grade: l.grade.trim() || null,
          qualityNotes: l.qualityNotes.trim() || null,
          expiryDate: l.expiryDate || null,
        })),
      });
      toast(`Purchase order ${res.data.poNumber} created.`);
      router.push(`/admin/procurement/${res.data.id}`);
    } catch (err) {
      setError(errorMessage(err));
      if (err instanceof ApiError) setFe(err.fieldErrors);
      setSaving(false);
    }
  }

  if (suppliers.error) return <ErrorAlert message={suppliers.error} onRetry={suppliers.reload} />;
  if (products.error) return <ErrorAlert message={products.error} onRetry={products.reload} />;
  if (suppliers.loading || products.loading) return <Loading label="Loading suppliers and products…" />;

  const head = (
    <AdminPageHead
      title="New purchase order"
      description="For fruit bought from suppliers. Orchard fruit is recorded as a harvest instead."
      actions={
        <Link href="/admin/procurement" className="btn btn-outline-secondary">
          <Icon name="back" size={18} /> Purchase orders
        </Link>
      }
    />
  );

  if (!suppliers.data?.data.length) {
    return (
      <>
        {head}
        <EmptyState title="No active suppliers" action={{ href: '/admin/suppliers', label: 'Manage suppliers' }}>
          Add or reactivate a supplier before raising a purchase order.
        </EmptyState>
      </>
    );
  }
  if (!productList.length) {
    return (
      <>
        {head}
        <EmptyState title="No procured products" action={{ href: '/admin/products/new', label: 'Add product' }}>
          Purchase orders are for products with the source set to procured.
        </EmptyState>
      </>
    );
  }

  const chosen = new Set(lines.map((l) => l.productId).filter(Boolean));

  return (
    <>
      {head}
      <form onSubmit={submit} noValidate>
        {error && <ErrorAlert message={error} />}
        <div className="fb-panel mb-4">
          <div className="row g-3">
            <div className="col-md-6">
              <Field label="Supplier" htmlFor="po-supplier" error={fe.supplierId} className="">
                <select id="po-supplier" className={`form-select ${fe.supplierId ? 'is-invalid' : ''}`} value={supplierId} onChange={(e) => setSupplierId(e.target.value)} required>
                  <option value="">Choose a supplier</option>
                  {suppliers.data.data.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                      {s.paymentTerms ? ` (${s.paymentTerms})` : ''}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="col-6 col-md-3">
              <Field label="Order date" htmlFor="po-orderDate" error={fe.orderDate} className="">
                <input id="po-orderDate" type="date" className={`form-control ${fe.orderDate ? 'is-invalid' : ''}`} value={orderDate} onChange={(e) => setOrderDate(e.target.value)} required />
              </Field>
            </div>
            <div className="col-6 col-md-3">
              <Field label="Expected delivery" htmlFor="po-expectedDate" error={fe.expectedDate} className="">
                <input id="po-expectedDate" type="date" className="form-control" value={expectedDate} min={orderDate} onChange={(e) => setExpectedDate(e.target.value)} />
              </Field>
            </div>
            <div className="col-12">
              <Field label="Notes (optional)" htmlFor="po-notes" error={fe.notes} className="">
                <textarea id="po-notes" rows={2} maxLength={500} className="form-control" value={notes} onChange={(e) => setNotes(e.target.value)} />
              </Field>
            </div>
          </div>
        </div>

        <h2 className="h5">Items</h2>
        {fe.items && <div className="text-danger small mb-2">{fe.items}</div>}
        {lines.map((l, i) => {
          const p = byId.get(l.productId);
          const err = (k: string) => fe[`items.${i}.${k}`];
          return (
            <div className="fb-panel mb-3" key={l.key}>
              <div className="row g-3 align-items-end">
                <div className="col-12 col-lg-4">
                  <Field label="Product" htmlFor={`li-p-${l.key}`} error={err('productId')} className="">
                    <select id={`li-p-${l.key}`} className={`form-select ${err('productId') ? 'is-invalid' : ''}`} value={l.productId} onChange={(e) => setLine(l.key, { productId: e.target.value })} required>
                      <option value="">Choose a product</option>
                      {productList.map((prod) => (
                        <option key={prod.id} value={prod.id} disabled={chosen.has(String(prod.id)) && String(prod.id) !== l.productId}>
                          {prod.name} ({prod.unit}){prod.isActive ? '' : ' (inactive)'}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
                <div className="col-6 col-md-3 col-lg-2">
                  <Field label={`Quantity${p ? ` (${p.unit})` : ''}`} htmlFor={`li-q-${l.key}`} error={err('quantity')} className="">
                    <input id={`li-q-${l.key}`} type="number" min={0} step="any" inputMode="decimal" className={`form-control ${err('quantity') ? 'is-invalid' : ''}`} value={l.quantity} onChange={(e) => setLine(l.key, { quantity: e.target.value })} required />
                  </Field>
                </div>
                <div className="col-6 col-md-3 col-lg-2">
                  <Field label="Unit cost (₹)" htmlFor={`li-c-${l.key}`} error={err('unitCost')} className="">
                    <input id={`li-c-${l.key}`} type="number" min={0} step="0.01" inputMode="decimal" className={`form-control ${err('unitCost') ? 'is-invalid' : ''}`} value={l.unitCost} onChange={(e) => setLine(l.key, { unitCost: e.target.value })} required />
                  </Field>
                </div>
                <div className="col-6 col-md-3 col-lg-2">
                  <Field label="Expiry date" htmlFor={`li-e-${l.key}`} error={err('expiryDate')} className="">
                    <input id={`li-e-${l.key}`} type="date" className="form-control" value={l.expiryDate} min={orderDate} onChange={(e) => setLine(l.key, { expiryDate: e.target.value })} />
                  </Field>
                </div>
                <div className="col-6 col-md-3 col-lg-2 text-lg-end">
                  <div className="small text-muted-fb">Line total</div>
                  <div className="fw-semibold">{formatPrice(lineTotal(l))}</div>
                </div>
                <div className="col-6 col-md-4">
                  <Field label="Grade (optional)" htmlFor={`li-g-${l.key}`} error={err('grade')} className="">
                    <input id={`li-g-${l.key}`} maxLength={40} className="form-control" value={l.grade} onChange={(e) => setLine(l.key, { grade: e.target.value })} />
                  </Field>
                </div>
                <div className="col-12 col-md-6">
                  <Field label="Quality notes (optional)" htmlFor={`li-n-${l.key}`} error={err('qualityNotes')} className="">
                    <input id={`li-n-${l.key}`} maxLength={300} className="form-control" value={l.qualityNotes} onChange={(e) => setLine(l.key, { qualityNotes: e.target.value })} />
                  </Field>
                </div>
                <div className="col-6 col-md-2 text-end">
                  <button type="button" className="btn btn-outline-danger" onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))} disabled={lines.length === 1} aria-label={`Remove item ${i + 1}`}>
                    <Icon name="trash" size={16} /> Remove
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        <div className="d-flex flex-wrap justify-content-between align-items-center gap-3 mb-4">
          <button type="button" className="btn btn-outline-secondary" onClick={() => setLines((ls) => [...ls, newLine()])} disabled={lines.length >= 50 || chosen.size >= productList.length}>
            <Icon name="plus" size={18} /> Add item
          </button>
          <div className="fs-5">
            Total <strong>{formatPrice(Math.round(total * 100) / 100)}</strong>
          </div>
        </div>

        <div className="d-flex flex-wrap gap-2">
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving && <span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />}
            Create purchase order
          </button>
          <Link href="/admin/procurement" className="btn btn-outline-secondary">
            Cancel
          </Link>
        </div>
      </form>
    </>
  );
}
