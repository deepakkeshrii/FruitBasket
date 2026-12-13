'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { AdminPageHead, Can, StatCard } from '@/components/admin/AdminShell';
import { AdjustStockModal, ThresholdModal, type StockTarget } from '@/components/admin/StockModals';
import { EmptyState, ErrorAlert, Loading, Pagination } from '@/components/common/Feedback';
import { Icon } from '@/components/common/Icon';
import { useApi } from '@/hooks/useApi';
import { formatDate, formatPrice, formatQty, humanize } from '@/lib/utils/format';
import type { Paged, Product } from '@/types';
import type { StockBatch, StockTransaction, StockTxType } from '@/types/admin-catalog';

const TX_TYPES: StockTxType[] = ['harvest', 'procurement', 'sale', 'cancellation', 'return', 'adjustment', 'spoilage'];

function batchSource(b: StockBatch) {
  if (b.sourceType === 'orchard') return b.harvestCode ? `Harvest ${b.harvestCode}${b.orchardBlock ? ` · ${b.orchardBlock}` : ''}` : 'Orchard harvest';
  if (b.sourceType === 'procurement') return b.poNumber ? `${b.poNumber}${b.supplierName ? ` · ${b.supplierName}` : ''}` : 'Purchase order';
  return 'Manual adjustment';
}

export default function InventoryDetailPage() {
  const { productId } = useParams<{ productId: string }>();
  const product = useApi<{ data: Product }>(productId ? `/products/${productId}` : null);
  const [activeOnly, setActiveOnly] = useState(true);
  const [batchPage, setBatchPage] = useState(1);
  const [txType, setTxType] = useState('');
  const [txPage, setTxPage] = useState(1);
  const [adjust, setAdjust] = useState<StockTarget | null>(null);
  const [threshold, setThreshold] = useState<StockTarget | null>(null);

  const batches = useApi<Paged<StockBatch>>(productId ? '/inventory/batches' : null, {
    productId,
    activeOnly: activeOnly ? 'true' : undefined,
    page: batchPage,
    limit: 25,
  });
  const txs = useApi<Paged<StockTransaction>>(productId ? '/inventory/transactions' : null, {
    productId,
    type: txType,
    page: txPage,
    limit: 25,
  });

  const refreshAll = () => {
    void product.reload();
    void batches.reload();
    void txs.reload();
  };

  if (product.error) return <ErrorAlert message={product.error} onRetry={product.reload} />;
  if (product.loading && !product.data) return <Loading label="Loading stock details…" />;
  const p = product.data?.data;
  if (!p) return null;

  const target: StockTarget = {
    productId: p.id,
    name: p.name,
    unit: p.unit,
    quantityOnHand: p.stock.available,
    lowStockThreshold: p.stock.lowStockThreshold ?? 0,
  };
  // FIFO order: earliest expiry first, then oldest receipt (matches how sales draw stock).
  const fifo = (batches.data?.data ?? [])
    .slice()
    .sort((a, b) => (a.expiryDate ?? '9999').localeCompare(b.expiryDate ?? '9999') || a.receivedAt.localeCompare(b.receivedAt) || a.id - b.id);
  const lowStock = p.stock.available <= (p.stock.lowStockThreshold ?? 0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return (
    <>
      <AdminPageHead
        title={p.name}
        description={`${p.sku} · ${p.sourceType === 'orchard' ? 'Own orchard' : 'Procured'} · stock batches and movements`}
        actions={
          <>
            <Link href="/admin/inventory" className="btn btn-outline-secondary">
              <Icon name="back" size={18} /> Inventory
            </Link>
            <Can any={['inventory.manage']}>
              <button type="button" className="btn btn-outline-secondary" onClick={() => setThreshold(target)}>
                Alert level
              </button>
              <button type="button" className="btn btn-primary" onClick={() => setAdjust(target)}>
                Adjust stock
              </button>
            </Can>
          </>
        }
      />

      <div className="row g-3 mb-4">
        <div className="col-6 col-md-3">
          <StatCard label="On hand" value={formatQty(p.stock.available, p.unit)} alert={lowStock} sub={lowStock ? 'At or below alert level' : undefined} />
        </div>
        <div className="col-6 col-md-3">
          <StatCard label="Alert level" value={formatQty(p.stock.lowStockThreshold ?? 0, p.unit)} />
        </div>
        <div className="col-6 col-md-3">
          <StatCard label="Selling price" value={formatPrice(p.price)} />
        </div>
        <div className="col-6 col-md-3">
          <StatCard label="Units sold" value={formatQty(p.unitsSold, p.unit)} />
        </div>
      </div>

      <section className="mb-5" aria-labelledby="batches-h">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
          <h2 className="h5 mb-0" id="batches-h">
            Batches
          </h2>
          <div className="form-check form-switch mb-0">
            <input
              id="b-active"
              className="form-check-input"
              type="checkbox"
              role="switch"
              checked={activeOnly}
              onChange={(e) => {
                setActiveOnly(e.target.checked);
                setBatchPage(1);
              }}
            />
            <label htmlFor="b-active" className="form-check-label">
              With stock remaining only
            </label>
          </div>
        </div>
        <p className="small text-muted-fb">Sales take stock from the batch that expires first, then the oldest received (FIFO). Listed in that order.</p>
        {batches.error ? (
          <ErrorAlert message={batches.error} onRetry={batches.reload} />
        ) : batches.loading && !batches.data ? (
          <Loading label="Loading batches…" />
        ) : fifo.length === 0 ? (
          <EmptyState title={activeOnly ? 'No batches with stock' : 'No batches yet'}>Stock arrives through orchard harvests, purchase orders or adjustments.</EmptyState>
        ) : (
          <>
            <div className="table-responsive fb-table">
              <table className="table align-middle">
                <thead>
                  <tr>
                    <th scope="col">Batch</th>
                    <th scope="col">From</th>
                    <th scope="col">Received</th>
                    <th scope="col">Expires</th>
                    <th scope="col" className="num">Received qty</th>
                    <th scope="col" className="num">Remaining</th>
                    <th scope="col" className="num">Unit cost</th>
                    <th scope="col">Grade</th>
                  </tr>
                </thead>
                <tbody>
                  {fifo.map((b) => {
                    const expired = b.expiryDate && new Date(b.expiryDate) < today && b.quantityRemaining > 0;
                    return (
                      <tr key={b.id} className={b.quantityRemaining <= 0 ? 'text-muted-fb' : undefined}>
                        <td className="fw-semibold text-nowrap">{b.batchCode}</td>
                        <td className="small">{batchSource(b)}</td>
                        <td className="text-nowrap">{formatDate(b.receivedAt)}</td>
                        <td className={`text-nowrap ${expired ? 'text-danger fw-semibold' : ''}`}>
                          {formatDate(b.expiryDate)}
                          {expired && <div className="small">Expired</div>}
                        </td>
                        <td className="num">{formatQty(b.quantityReceived, b.unit)}</td>
                        <td className="num fw-semibold">{formatQty(b.quantityRemaining, b.unit)}</td>
                        <td className="num">{formatPrice(b.unitCost)}</td>
                        <td>{b.grade ?? '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {batches.data && <Pagination page={batches.data.meta.page} totalPages={batches.data.meta.totalPages} onPage={setBatchPage} />}
          </>
        )}
      </section>

      <section aria-labelledby="ledger-h">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
          <h2 className="h5 mb-0" id="ledger-h">
            Stock movements
          </h2>
          <select
            className="form-select w-auto"
            aria-label="Movement type"
            value={txType}
            onChange={(e) => {
              setTxType(e.target.value);
              setTxPage(1);
            }}
          >
            <option value="">All movements</option>
            {TX_TYPES.map((t) => (
              <option key={t} value={t}>
                {humanize(t)}
              </option>
            ))}
          </select>
        </div>
        {txs.error ? (
          <ErrorAlert message={txs.error} onRetry={txs.reload} />
        ) : txs.loading && !txs.data ? (
          <Loading label="Loading movements…" />
        ) : !txs.data || txs.data.data.length === 0 ? (
          <EmptyState title="No stock movements">{txType ? 'Try a different movement type.' : 'Nothing has moved in or out yet.'}</EmptyState>
        ) : (
          <>
            <div className="table-responsive fb-table">
              <table className="table align-middle">
                <thead>
                  <tr>
                    <th scope="col">When</th>
                    <th scope="col">Type</th>
                    <th scope="col" className="num">Change</th>
                    <th scope="col" className="num">Balance</th>
                    <th scope="col">Batch</th>
                    <th scope="col">Details</th>
                    <th scope="col">By</th>
                  </tr>
                </thead>
                <tbody>
                  {txs.data.data.map((t) => (
                    <tr key={t.id}>
                      <td className="text-nowrap small">{formatDate(t.createdAt, true)}</td>
                      <td>{humanize(t.type)}</td>
                      <td className={`num fw-semibold ${t.quantityChange < 0 ? 'text-danger' : 'text-success'}`}>
                        {t.quantityChange > 0 ? '+' : '−'}
                        {formatQty(Math.abs(t.quantityChange), t.unit)}
                      </td>
                      <td className="num">{formatQty(t.balanceAfter, t.unit)}</td>
                      <td className="small text-nowrap">{t.batchCode ?? '—'}</td>
                      <td className="small">
                        {t.referenceType === 'order' && t.referenceId ? (
                          <Link href={`/admin/orders/${t.referenceId}`}>{t.reason ?? `Order #${t.referenceId}`}</Link>
                        ) : t.referenceType === 'procurement_order' && t.referenceId ? (
                          <Link href={`/admin/procurement/${t.referenceId}`}>{t.reason ?? 'Purchase order'}</Link>
                        ) : (
                          t.reason ?? '—'
                        )}
                      </td>
                      <td className="small">{t.createdBy ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={txs.data.meta.page} totalPages={txs.data.meta.totalPages} onPage={setTxPage} />
          </>
        )}
      </section>

      <AdjustStockModal target={adjust} onClose={() => setAdjust(null)} onDone={refreshAll} />
      <ThresholdModal target={threshold} onClose={() => setThreshold(null)} onDone={refreshAll} />
    </>
  );
}
