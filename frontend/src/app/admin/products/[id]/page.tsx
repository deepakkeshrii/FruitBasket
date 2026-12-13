'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { AdminPageHead, Can } from '@/components/admin/AdminShell';
import { Modal } from '@/components/admin/Modal';
import { ProductForm } from '@/components/admin/ProductForm';
import { ErrorAlert, Field, Loading, StatusBadge } from '@/components/common/Feedback';
import { Icon } from '@/components/common/Icon';
import { useToast } from '@/components/common/Toast';
import { useAuth } from '@/features/auth/AuthProvider';
import { useApi } from '@/hooks/useApi';
import { ApiError, api, errorMessage } from '@/lib/api/client';
import { formatPrice, formatQty } from '@/lib/utils/format';
import type { Product } from '@/types';
import type { WholesalePricing } from '@/types/admin-catalog';

type Tab = 'details' | 'photos' | 'wholesale';

export default function EditProductPage() {
  const { id } = useParams<{ id: string }>();
  const toast = useToast();
  const { data, error, loading, reload, setData } = useApi<{ data: Product }>(id ? `/products/${id}` : null);
  const [tab, setTab] = useState<Tab>('details');
  const [confirmOff, setConfirmOff] = useState(false);
  const [busy, setBusy] = useState(false);
  const product = data?.data;

  const update = (p: Product) => setData({ data: p });

  async function deactivate() {
    if (!product) return;
    setBusy(true);
    try {
      await api.delete(`/products/${product.id}`);
      toast(`${product.name} is now inactive and hidden from the shop.`);
      setConfirmOff(false);
      await reload();
    } catch (e) {
      toast(errorMessage(e), 'danger');
    } finally {
      setBusy(false);
    }
  }

  if (error) return <ErrorAlert message={error} onRetry={reload} />;
  if (loading && !product) return <Loading label="Loading product…" />;
  if (!product) return null;

  return (
    <>
      <AdminPageHead
        title={product.name}
        description={`${product.sku} · ${product.category.name} · ${product.sourceType === 'orchard' ? 'Own orchard' : 'Procured'}`}
        actions={
          <>
            <Link href="/admin/products" className="btn btn-outline-secondary">
              <Icon name="back" size={18} /> All products
            </Link>
            {product.isActive && (
              <Link href={`/products/${product.slug}`} className="btn btn-outline-secondary" target="_blank" rel="noopener">
                View in shop
              </Link>
            )}
            {product.isActive && (
              <Can any={['products.manage']}>
                <button type="button" className="btn btn-outline-danger" onClick={() => setConfirmOff(true)}>
                  Deactivate
                </button>
              </Can>
            )}
          </>
        }
      />

      <div className="d-flex flex-wrap gap-3 mb-3 small">
        <StatusBadge status={product.isActive ? 'active' : 'inactive'} />
        <span>Price {formatPrice(product.price)}</span>
        <span>In stock {formatQty(product.stock.available, product.unit)}</span>
        <span>Sold {formatQty(product.unitsSold, product.unit)}</span>
      </div>

      <ul className="nav nav-tabs mb-4" role="tablist">
        {(
          [
            ['details', 'Details'],
            ['photos', `Photos (${product.images.length})`],
            ['wholesale', 'Wholesale pricing'],
          ] as [Tab, string][]
        ).map(([k, label]) => (
          <li className="nav-item" key={k} role="presentation">
            <button type="button" role="tab" aria-selected={tab === k} className={`nav-link ${tab === k ? 'active' : ''}`} onClick={() => setTab(k)}>
              {label}
            </button>
          </li>
        ))}
      </ul>

      {tab === 'details' && (
        <ProductForm
          key={product.id}
          product={product}
          onSaved={(p) => {
            update(p);
            toast('Product saved.');
          }}
        />
      )}
      {tab === 'photos' && <PhotosPanel product={product} onChange={update} />}
      {tab === 'wholesale' && <WholesalePanel product={product} />}

      <Modal
        open={confirmOff}
        title="Deactivate product?"
        onClose={() => setConfirmOff(false)}
        size="sm"
        footer={
          <>
            <button type="button" className="btn btn-outline-secondary" onClick={() => setConfirmOff(false)} disabled={busy}>
              Keep active
            </button>
            <button type="button" className="btn btn-danger" onClick={deactivate} disabled={busy}>
              {busy && <span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />}
              Deactivate
            </button>
          </>
        }
      >
        <p className="mb-0">
          {product.name} will be hidden from the shop and removed from customers&apos; carts. Order history is kept. You can switch it back on from
          the details tab.
        </p>
      </Modal>
    </>
  );
}

const MAX_IMAGES = 8;

function PhotosPanel({ product, onChange }: { product: Product; onChange: (p: Product) => void }) {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const remaining = MAX_IMAGES - product.images.length;

  async function run(key: string, fn: () => Promise<{ data: Product }>, done: string) {
    setBusy(key);
    setError(null);
    try {
      const res = await fn();
      onChange(res.data);
      toast(done);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  function onFiles(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!files.length) return;
    if (files.length > Math.min(6, remaining)) {
      setError(remaining <= 0 ? 'This product already has 8 photos. Delete one first.' : `You can add up to ${Math.min(6, remaining)} more photos at a time.`);
      return;
    }
    const form = new FormData();
    files.forEach((f) => form.append('images', f));
    void run('upload', () => api.upload<{ data: Product }>(`/products/${product.id}/images`, form), files.length === 1 ? 'Photo uploaded.' : `${files.length} photos uploaded.`);
  }

  return (
    <div className="fb-panel">
      <div className="d-flex flex-wrap justify-content-between align-items-start gap-2 mb-3">
        <div>
          <h2 className="h5 mb-1">Photos</h2>
          <p className="small text-muted-fb mb-0">JPEG, PNG or WebP. Up to {MAX_IMAGES} photos. The primary photo is used on product cards.</p>
        </div>
        <Can any={['products.manage']}>
          <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" multiple className="d-none" onChange={onFiles} aria-label="Choose photos to upload" />
          <button type="button" className="btn btn-primary" onClick={() => inputRef.current?.click()} disabled={!!busy || remaining <= 0}>
            {busy === 'upload' ? <span className="spinner-border spinner-border-sm me-2" aria-hidden="true" /> : <Icon name="plus" size={18} />} Upload photos
          </button>
        </Can>
      </div>
      {error && <ErrorAlert message={error} />}
      {product.images.length === 0 ? (
        <div className="fb-empty py-4">
          <h3 className="h5">No photos yet</h3>
          <p className="mb-0">
            {product.primaryImage ? 'The shop is showing a placeholder illustration. Upload a real photo to replace it.' : 'Upload a photo so customers can see the fruit.'}
          </p>
        </div>
      ) : (
        <div className="row g-3">
          {product.images.map((img) => (
            <div className="col-6 col-md-4 col-xl-3" key={img.id}>
              <div className={`border rounded-3 overflow-hidden h-100 d-flex flex-column ${img.isPrimary ? 'border-success border-2' : ''}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.url} alt={img.altText} className="w-100" style={{ aspectRatio: '1 / 1', objectFit: 'cover' }} loading="lazy" />
                <div className="p-2 d-flex flex-wrap gap-1 align-items-center mt-auto">
                  {img.isPrimary ? (
                    <span className="badge text-bg-success">Primary</span>
                  ) : (
                    <Can any={['products.manage']}>
                      <button
                        type="button"
                        className="btn btn-sm btn-outline-secondary"
                        disabled={!!busy}
                        onClick={() =>
                          run(`p${img.id}`, () => api.patch<{ data: Product }>(`/products/${product.id}/images/primary`, { primaryImageId: img.id }), 'Primary photo updated.')
                        }
                      >
                        Make primary
                      </button>
                    </Can>
                  )}
                  <Can any={['products.manage']}>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline-danger ms-auto"
                      aria-label="Delete photo"
                      disabled={!!busy}
                      onClick={() => {
                        if (window.confirm('Delete this photo?')) void run(`d${img.id}`, () => api.delete<{ data: Product }>(`/products/${product.id}/images/${img.id}`), 'Photo deleted.');
                      }}
                    >
                      {busy === `d${img.id}` ? <span className="spinner-border spinner-border-sm" aria-hidden="true" /> : <Icon name="trash" size={16} />}
                    </button>
                  </Can>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface TierRow {
  key: number;
  minQuantity: string;
  pricePerUnit: string;
}

function WholesalePanel({ product }: { product: Product }) {
  const toast = useToast();
  const { user } = useAuth();
  const canEdit = !!user?.permissions.includes('wholesale.manage');
  const { data, error, loading, reload } = useApi<{ data: WholesalePricing }>(`/wholesale/pricing/${product.id}`);
  const [rows, setRows] = useState<TierRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const nextKey = useRef(1);

  useEffect(() => {
    if (data) setRows(data.data.tiers.map((t) => ({ key: nextKey.current++, minQuantity: String(t.minQuantity), pricePerUnit: String(t.pricePerUnit) })));
  }, [data]);

  if (product.sourceType !== 'orchard') {
    return (
      <div className="fb-panel">
        <h2 className="h5">Wholesale pricing</h2>
        <p className="mb-0 text-muted-fb">
          Only own-orchard products can have wholesale pricing. Externally procured fruits are retail-only.
          {data && data.data.tiers.length > 0 && ' This product still has old tiers saved; they are not offered to buyers.'}
        </p>
      </div>
    );
  }
  if (error) return <ErrorAlert message={error} onRetry={reload} />;
  if (loading || !data) return <Loading label="Loading wholesale prices…" />;

  const retail = data.data.retailPrice;

  async function save() {
    setSaving(true);
    setSaveError(null);
    setFe({});
    try {
      const tiers = rows
        .filter((r) => r.minQuantity.trim() !== '' || r.pricePerUnit.trim() !== '')
        .map((r) => ({ minQuantity: Number(r.minQuantity), pricePerUnit: Number(r.pricePerUnit) }))
        .sort((a, b) => a.minQuantity - b.minQuantity);
      const res = await api.put<{ data: WholesalePricing }>(`/wholesale/pricing/${product.id}`, { tiers });
      setRows(res.data.tiers.map((t) => ({ key: nextKey.current++, minQuantity: String(t.minQuantity), pricePerUnit: String(t.pricePerUnit) })));
      toast(tiers.length ? 'Wholesale prices saved.' : 'Wholesale pricing removed.');
    } catch (e) {
      setSaveError(errorMessage(e));
      if (e instanceof ApiError) setFe(e.fieldErrors);
    } finally {
      setSaving(false);
    }
  }

  const setRow = (key: number, patch: Partial<TierRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  return (
    <div className="fb-panel">
      <h2 className="h5 mb-1">Wholesale pricing</h2>
      <p className="small text-muted-fb">
        Price per {product.unit} for approved wholesale buyers by minimum order quantity. Retail price is {formatPrice(retail)}; wholesale prices cannot
        be higher. Up to 10 tiers. Remove all tiers to stop selling this product wholesale.
      </p>
      {saveError && <ErrorAlert message={saveError} />}
      {fe.tiers && <div className="text-danger small mb-2">{fe.tiers}</div>}
      {rows.length === 0 && <p className="text-muted-fb">No wholesale tiers. This product is retail only.</p>}
      {rows.map((r, i) => (
        <div className="row g-2 align-items-end mb-2" key={r.key}>
          <div className="col-5 col-md-3">
            <Field label={`Min quantity (${product.unit})`} htmlFor={`tier-q-${r.key}`} error={fe[`tiers.${i}.minQuantity`]} className="">
              <input
                id={`tier-q-${r.key}`}
                type="number"
                min={0}
                step="any"
                inputMode="decimal"
                className="form-control"
                value={r.minQuantity}
                disabled={!canEdit}
                onChange={(e) => setRow(r.key, { minQuantity: e.target.value })}
              />
            </Field>
          </div>
          <div className="col-5 col-md-3">
            <Field label="Price per unit (₹)" htmlFor={`tier-p-${r.key}`} error={fe[`tiers.${i}.pricePerUnit`]} className="">
              <input
                id={`tier-p-${r.key}`}
                type="number"
                min={0}
                step="0.01"
                inputMode="decimal"
                className={`form-control ${Number(r.pricePerUnit) > retail ? 'is-invalid' : ''}`}
                value={r.pricePerUnit}
                disabled={!canEdit}
                onChange={(e) => setRow(r.key, { pricePerUnit: e.target.value })}
              />
            </Field>
          </div>
          {canEdit && (
            <div className="col-2 col-md-1">
              <button type="button" className="btn btn-outline-danger" aria-label="Remove tier" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}>
                <Icon name="trash" size={16} />
              </button>
            </div>
          )}
        </div>
      ))}
      {canEdit ? (
        <div className="d-flex flex-wrap gap-2 mt-3">
          <button
            type="button"
            className="btn btn-outline-secondary"
            disabled={rows.length >= 10}
            onClick={() => setRows((rs) => [...rs, { key: nextKey.current++, minQuantity: '', pricePerUnit: '' }])}
          >
            <Icon name="plus" size={18} /> Add tier
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>
            {saving && <span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />}
            Save wholesale prices
          </button>
        </div>
      ) : (
        <p className="small text-muted-fb mt-3 mb-0">You need wholesale management access to change these prices.</p>
      )}
    </div>
  );
}
