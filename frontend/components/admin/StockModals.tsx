'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Modal } from '@/components/admin/Modal';
import { ErrorAlert, Field } from '@/components/common/Feedback';
import { useToast } from '@/components/common/Toast';
import { useApi } from '@/hooks/useApi';
import { ApiError, api, errorMessage } from '@/lib/api/client';
import { formatDate, formatQty } from '@/lib/utils/format';
import type { Paged, Unit } from '@/types';
import type { StockBatch } from '@/types/admin-catalog';

export interface StockTarget {
  productId: number;
  name: string;
  unit: Unit;
  quantityOnHand: number;
  lowStockThreshold: number;
}

type Mode = 'add' | 'remove' | 'spoilage';

/** Manual stock adjustment / spoilage write-off (POST /inventory/adjustments). */
export function AdjustStockModal({ target, onClose, onDone }: { target: StockTarget | null; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [mode, setMode] = useState<Mode>('add');
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState('');
  const [unitCost, setUnitCost] = useState('');
  const [grade, setGrade] = useState('');
  const [batchId, setBatchId] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});

  const removing = mode !== 'add';
  const batches = useApi<Paged<StockBatch>>(target && removing ? '/inventory/batches' : null, {
    productId: target?.productId,
    activeOnly: 'true',
    limit: 100,
  });

  useEffect(() => {
    if (!target) return;
    setMode('add');
    setQty('');
    setReason('');
    setUnitCost('');
    setGrade('');
    setBatchId('');
    setError(null);
    setFe({});
  }, [target]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!target) return;
    setSaving(true);
    setError(null);
    setFe({});
    const n = Number(qty);
    const body = {
      productId: target.productId,
      type: mode === 'spoilage' ? 'spoilage' : 'adjustment',
      quantityChange: qty.trim() === '' || Number.isNaN(n) ? qty : removing ? -Math.abs(n) : Math.abs(n),
      reason: reason.trim(),
      ...(removing && batchId ? { batchId: Number(batchId) } : {}),
      ...(!removing && unitCost.trim() !== '' ? { unitCost: Number(unitCost) } : {}),
      ...(!removing && grade.trim() ? { grade: grade.trim() } : {}),
    };
    try {
      const res = await api.post<{ data: { productId: number; quantityOnHand: number } }>('/inventory/adjustments', body);
      toast(`Stock updated. ${target.name} now has ${formatQty(res.data.quantityOnHand, target.unit)}.`);
      onDone();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      if (err instanceof ApiError) setFe(err.fieldErrors);
    } finally {
      setSaving(false);
    }
  }

  const activeBatches = (batches.data?.data ?? [])
    .slice()
    .sort((a, b) => (a.expiryDate ?? '9999').localeCompare(b.expiryDate ?? '9999') || a.receivedAt.localeCompare(b.receivedAt));

  return (
    <Modal
      open={!!target}
      title={target ? `Adjust stock: ${target.name}` : 'Adjust stock'}
      onClose={() => !saving && onClose()}
      footer={
        <>
          <button type="button" className="btn btn-outline-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" form="adjust-form" className="btn btn-primary" disabled={saving}>
            {saving && <span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />}
            Save adjustment
          </button>
        </>
      }
    >
      {target && (
        <form id="adjust-form" onSubmit={submit} noValidate>
          <p className="small text-muted-fb">Current stock: {formatQty(target.quantityOnHand, target.unit)}</p>
          {error && <ErrorAlert message={error} />}
          <fieldset className="mb-3">
            <legend className="form-label fs-6">What happened?</legend>
            {(
              [
                ['add', 'Add stock', 'Found extra stock or correcting a count upwards'],
                ['remove', 'Remove stock', 'Correcting a count downwards'],
                ['spoilage', 'Write off spoilage', 'Fruit that has gone bad or was damaged'],
              ] as [Mode, string, string][]
            ).map(([m, label, hint]) => (
              <div className="form-check" key={m}>
                <input className="form-check-input" type="radio" name="adj-mode" id={`adj-${m}`} checked={mode === m} onChange={() => setMode(m)} />
                <label className="form-check-label" htmlFor={`adj-${m}`}>
                  {label} <span className="small text-muted-fb">· {hint}</span>
                </label>
              </div>
            ))}
          </fieldset>
          <Field label={`Quantity to ${removing ? 'remove' : 'add'} (${target.unit})`} htmlFor="adj-qty" error={fe.quantityChange}>
            <input id="adj-qty" type="number" min={0} step="any" inputMode="decimal" className={`form-control ${fe.quantityChange ? 'is-invalid' : ''}`} value={qty} onChange={(e) => setQty(e.target.value)} required />
          </Field>
          {removing ? (
            <Field label="Take from batch" htmlFor="adj-batch" error={fe.batchId} hint="Leave on automatic to use the oldest stock first (FIFO).">
              <select id="adj-batch" className="form-select" value={batchId} onChange={(e) => setBatchId(e.target.value)} disabled={batches.loading}>
                <option value="">Automatic (oldest first)</option>
                {activeBatches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.batchCode} · {formatQty(b.quantityRemaining, b.unit)} left{b.expiryDate ? ` · expires ${formatDate(b.expiryDate)}` : ''}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <div className="row g-2">
              <div className="col-6">
                <Field label="Unit cost (₹, optional)" htmlFor="adj-cost" error={fe.unitCost}>
                  <input id="adj-cost" type="number" min={0} step="0.01" inputMode="decimal" className="form-control" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} />
                </Field>
              </div>
              <div className="col-6">
                <Field label="Grade (optional)" htmlFor="adj-grade" error={fe.grade}>
                  <input id="adj-grade" className="form-control" maxLength={40} value={grade} onChange={(e) => setGrade(e.target.value)} />
                </Field>
              </div>
            </div>
          )}
          <Field label="Reason" htmlFor="adj-reason" error={fe.reason} className="mb-0">
            <textarea id="adj-reason" rows={2} maxLength={300} className={`form-control ${fe.reason ? 'is-invalid' : ''}`} value={reason} onChange={(e) => setReason(e.target.value)} required />
          </Field>
        </form>
      )}
    </Modal>
  );
}

/** Set the low-stock alert level (PUT /inventory/:productId/threshold). */
export function ThresholdModal({ target, onClose, onDone }: { target: StockTarget | null; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [value, setValue] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});

  useEffect(() => {
    if (target) {
      setValue(String(target.lowStockThreshold));
      setError(null);
      setFe({});
    }
  }, [target]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!target) return;
    setSaving(true);
    setError(null);
    setFe({});
    try {
      await api.put(`/inventory/${target.productId}/threshold`, { lowStockThreshold: value.trim() === '' ? '' : Number(value) });
      toast('Low-stock level saved.');
      onDone();
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      if (err instanceof ApiError) setFe(err.fieldErrors);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open={!!target}
      title="Low-stock alert"
      size="sm"
      onClose={() => !saving && onClose()}
      footer={
        <>
          <button type="button" className="btn btn-outline-secondary" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" form="threshold-form" className="btn btn-primary" disabled={saving}>
            {saving && <span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />}
            Save
          </button>
        </>
      }
    >
      {target && (
        <form id="threshold-form" onSubmit={submit} noValidate>
          {error && <ErrorAlert message={error} />}
          <Field label={`Alert when ${target.name} falls to (${target.unit})`} htmlFor="thr-value" error={fe.lowStockThreshold} className="mb-0">
            <input id="thr-value" type="number" min={0} step="any" inputMode="decimal" className={`form-control ${fe.lowStockThreshold ? 'is-invalid' : ''}`} value={value} onChange={(e) => setValue(e.target.value)} required />
          </Field>
        </form>
      )}
    </Modal>
  );
}
