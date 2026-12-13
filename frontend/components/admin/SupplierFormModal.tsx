'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Modal } from '@/components/admin/Modal';
import { ErrorAlert, Field } from '@/components/common/Feedback';
import { useToast } from '@/components/common/Toast';
import { ApiError, api, errorMessage } from '@/lib/api/client';
import type { Supplier } from '@/types/admin-catalog';

type Key = 'name' | 'contactPerson' | 'phone' | 'email' | 'gstNumber' | 'address' | 'city' | 'state' | 'fruitsSupplied' | 'paymentTerms';
type Form = Record<Key, string> & { isActive: boolean };

const KEYS: Key[] = ['name', 'contactPerson', 'phone', 'email', 'gstNumber', 'address', 'city', 'state', 'fruitsSupplied', 'paymentTerms'];

function toForm(s?: Supplier | null): Form {
  const f = Object.fromEntries(KEYS.map((k) => [k, (s?.[k] as string | null | undefined) ?? ''])) as Record<Key, string>;
  return { ...f, isActive: s?.isActive ?? true };
}

/** Create (supplier = 'new') or edit a supplier. */
export function SupplierFormModal({ supplier, onClose, onSaved }: { supplier: Supplier | 'new' | null; onClose: () => void; onSaved: (s: Supplier) => void }) {
  const toast = useToast();
  const [form, setForm] = useState<Form>(() => toForm(null));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});

  useEffect(() => {
    if (supplier) {
      setForm(toForm(supplier === 'new' ? null : supplier));
      setError(null);
      setFe({});
    }
  }, [supplier]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!supplier) return;
    setSaving(true);
    setError(null);
    setFe({});
    const body: Record<string, unknown> = { isActive: form.isActive };
    for (const k of KEYS) body[k] = k === 'name' ? form[k].trim() : form[k].trim() || null;
    // phone/email/GST accept an empty string as "none"
    for (const k of ['phone', 'email', 'gstNumber'] as const) if (body[k] === null) body[k] = '';
    try {
      const res =
        supplier === 'new'
          ? await api.post<{ data: Supplier }>('/suppliers', body)
          : await api.put<{ data: Supplier }>(`/suppliers/${supplier.id}`, body);
      toast(supplier === 'new' ? 'Supplier added.' : 'Supplier saved.');
      onSaved(res.data);
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      if (err instanceof ApiError) setFe(err.fieldErrors);
    } finally {
      setSaving(false);
    }
  }

  const input = (k: Key, label: string, opts: { max: number; hint?: string; type?: string; col?: string } ) => (
    <div className={opts.col ?? 'col-md-6'}>
      <Field label={label} htmlFor={`sup-${k}`} error={fe[k]} hint={opts.hint} className="">
        <input
          id={`sup-${k}`}
          type={opts.type ?? 'text'}
          className={`form-control ${fe[k] ? 'is-invalid' : ''}`}
          maxLength={opts.max}
          value={form[k]}
          onChange={(e) => setForm((f) => ({ ...f, [k]: e.target.value }))}
          required={k === 'name'}
        />
      </Field>
    </div>
  );

  return (
    <Modal
      open={!!supplier}
      title={supplier === 'new' ? 'Add supplier' : 'Edit supplier'}
      size="lg"
      onClose={() => !saving && onClose()}
      footer={
        <>
          <button type="button" className="btn btn-outline-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" form="supplier-form" className="btn btn-primary" disabled={saving}>
            {saving && <span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />}
            {supplier === 'new' ? 'Add supplier' : 'Save changes'}
          </button>
        </>
      }
    >
      <form id="supplier-form" onSubmit={submit} noValidate>
        {error && <ErrorAlert message={error} />}
        <div className="row g-3">
          {input('name', 'Supplier name', { max: 150, col: 'col-12' })}
          {input('contactPerson', 'Contact person (optional)', { max: 120 })}
          {input('phone', 'Phone (optional)', { max: 20, type: 'tel', hint: '10-digit mobile number' })}
          {input('email', 'Email (optional)', { max: 191, type: 'email' })}
          {input('gstNumber', 'GSTIN (optional)', { max: 15, hint: '15 characters' })}
          {input('address', 'Address (optional)', { max: 300, col: 'col-12' })}
          {input('city', 'City (optional)', { max: 80 })}
          {input('state', 'State (optional)', { max: 80 })}
          {input('fruitsSupplied', 'Fruits supplied (optional)', { max: 300, hint: 'For example, Bananas, Papaya' })}
          {input('paymentTerms', 'Payment terms (optional)', { max: 100, hint: 'For example, Net 7' })}
          <div className="col-12">
            <div className="form-check form-switch">
              <input id="sup-active" type="checkbox" role="switch" className="form-check-input" checked={form.isActive} onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))} />
              <label htmlFor="sup-active" className="form-check-label">
                Active (can receive new purchase orders)
              </label>
            </div>
          </div>
        </div>
      </form>
    </Modal>
  );
}
