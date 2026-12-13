'use client';

import { useRealtime } from '@/features/realtime/RealtimeProvider';
import Link from 'next/link';
import { useState } from 'react';
import { AdminPageHead, Can } from '@/components/admin/AdminShell';
import { AdjustStockModal, ThresholdModal, type StockTarget } from '@/components/admin/StockModals';
import { EmptyState, ErrorAlert, Loading, Pagination } from '@/components/common/Feedback';
import { useApi, useDebounced } from '@/hooks/useApi';
import { formatDate, formatPrice, formatQty } from '@/lib/utils/format';
import type { Paged } from '@/types';
import type { InventoryRow } from '@/types/admin-catalog';

const toTarget = (r: InventoryRow): StockTarget => ({
  productId: r.productId,
  name: r.name,
  unit: r.unit,
  quantityOnHand: r.quantityOnHand,
  lowStockThreshold: r.lowStockThreshold,
});

export default function AdminInventoryPage() {
  const [search, setSearch] = useState('');
  const [source, setSource] = useState('');
  const [lowStock, setLowStock] = useState(false);
  const [page, setPage] = useState(1);
  const [adjust, setAdjust] = useState<StockTarget | null>(null);
  const [threshold, setThreshold] = useState<StockTarget | null>(null);
  const q = useDebounced(search.trim(), 300);

  const { data, error, loading, reload } = useApi<Paged<InventoryRow>>('/inventory', {
    search: q,
    source,
    lowStock: lowStock ? 'true' : undefined,
    page,
    limit: 50,
  });
  useRealtime(['stock.low', 'order.created', 'order.updated'], () => void reload());
  const filtered = !!(q || source || lowStock);

  return (
    <>
      <AdminPageHead title="Inventory" description="Stock on hand for every product. Low-stock items are listed first." />

      <div className="fb-filters align-items-center" role="search">
        <input
          type="search"
          className="form-control"
          placeholder="Search name or SKU"
          aria-label="Search inventory"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
        />
        <select
          className="form-select w-auto"
          aria-label="Source"
          value={source}
          onChange={(e) => {
            setSource(e.target.value);
            setPage(1);
          }}
        >
          <option value="">All sources</option>
          <option value="orchard">Own orchard</option>
          <option value="procured">Procured</option>
        </select>
        <div className="form-check form-switch ms-1">
          <input
            id="inv-low"
            className="form-check-input"
            type="checkbox"
            role="switch"
            checked={lowStock}
            onChange={(e) => {
              setLowStock(e.target.checked);
              setPage(1);
            }}
          />
          <label className="form-check-label" htmlFor="inv-low">
            Low stock only
          </label>
        </div>
      </div>

      {error ? (
        <ErrorAlert message={error} onRetry={reload} />
      ) : loading && !data ? (
        <Loading label="Loading stock…" />
      ) : !data || data.data.length === 0 ? (
        <EmptyState title={filtered ? 'Nothing matches these filters' : 'No products in inventory'}>
          {lowStock ? 'Every product is above its low-stock level.' : filtered ? 'Try a different search.' : 'Add products to start tracking stock.'}
        </EmptyState>
      ) : (
        <>
          <div className="table-responsive fb-table">
            <table className="table align-middle">
              <thead>
                <tr>
                  <th scope="col">Product</th>
                  <th scope="col">Source</th>
                  <th scope="col" className="num">On hand</th>
                  <th scope="col" className="num">Alert at</th>
                  <th scope="col" className="num">Batches</th>
                  <th scope="col" className="num">Value at cost</th>
                  <th scope="col">Last movement</th>
                  <th scope="col"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((r) => (
                  <tr key={r.productId} className={r.isLowStock ? 'table-warning' : undefined}>
                    <td>
                      <Link href={`/admin/inventory/${r.productId}`} className="fw-semibold text-decoration-none">
                        {r.name}
                      </Link>
                      <div className="small text-muted-fb">
                        {r.sku} · {r.category}
                        {!r.isActive && ' · inactive'}
                      </div>
                    </td>
                    <td>{r.sourceType === 'orchard' ? 'Orchard' : 'Procured'}</td>
                    <td className="num">
                      <span className={r.isLowStock ? 'text-danger fw-semibold' : 'fw-semibold'}>{formatQty(r.quantityOnHand, r.unit)}</span>
                      {r.isLowStock && <div className="small text-danger">Low stock</div>}
                    </td>
                    <td className="num">{formatQty(r.lowStockThreshold, r.unit)}</td>
                    <td className="num">{r.activeBatches}</td>
                    <td className="num">{formatPrice(r.stockValueAtCost)}</td>
                    <td className="small">{formatDate(r.lastMovementAt, true)}</td>
                    <td className="text-end text-nowrap">
                      <Can any={['inventory.manage']}>
                        <button type="button" className="btn btn-sm btn-outline-secondary me-1" onClick={() => setAdjust(toTarget(r))}>
                          Adjust
                        </button>
                        <button type="button" className="btn btn-sm btn-outline-secondary me-1" onClick={() => setThreshold(toTarget(r))}>
                          Alert level
                        </button>
                      </Can>
                      <Link href={`/admin/inventory/${r.productId}`} className="btn btn-sm btn-outline-secondary">
                        Batches
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.meta.page} totalPages={data.meta.totalPages} onPage={setPage} />
        </>
      )}

      <AdjustStockModal target={adjust} onClose={() => setAdjust(null)} onDone={reload} />
      <ThresholdModal target={threshold} onClose={() => setThreshold(null)} onDone={reload} />
    </>
  );
}
