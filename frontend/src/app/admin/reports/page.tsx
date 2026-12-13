'use client';

import Link from 'next/link';
import { useState, type ReactNode } from 'react';
import { AdminPageHead, StatCard } from '@/components/admin/AdminShell';
import { BarChart } from '@/components/admin/BarChart';
import { EmptyState, ErrorAlert, Loading, StatusBadge } from '@/components/common/Feedback';
import { useApi } from '@/hooks/useApi';
import { formatDate, formatNumber, formatPrice, formatPriceWhole, formatQty, humanize, ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL } from '@/lib/utils/format';
import type { OrderStatus, PaymentStatus } from '@/types';

// ------------------------------------------------------------------ response shapes (backend adminService)
interface Range { from: string; to: string; period?: Period }
type Period = 'daily' | 'weekly' | 'monthly';

interface SalesReport {
  range: Range;
  summary: { totalSales: number; totalOrders: number; averageOrderValue: number; cancelledOrReturnedOrders: number; cancelledOrReturnedValue: number };
  data: { period: string; orders: number; sales: number; deliveryFees: number; retailSales: number; wholesaleSales: number; averageOrderValue: number }[];
}
interface ProductReport {
  range: Range;
  data: { productId: number; name: string; sku: string; unit: string; sourceType: string; category: string | null; quantity: number; revenue: number; orders: number; averagePrice: number }[];
}
interface InventoryReport {
  summary: { products: number; lowStock: number; stockValueAtCost: number; stockValueAtRetail: number; orchardStock: number };
  data: {
    productId: number; name: string; sku: string; unit: string; sourceType: string; category: string; quantityOnHand: number; lowStockThreshold: number;
    isLowStock: boolean; stockValueAtCost: number; stockValueAtRetail: number; soldLast30Days: number; spoiledLast30Days: number;
    nextExpiry: string | null; daysOfCover: number | null;
  }[];
}
interface ProcurementReport {
  range: Range;
  summary: { totalPurchases: number; totalPaid: number; outstanding: number; orchardHarvestQuantity: number };
  bySupplier: { supplierId: number; name: string; orders: number; totalCost: number; amountPaid: number; outstanding: number }[];
  byProduct: { productId: number; name: string; unit: string; quantity: number; totalCost: number; averageUnitCost: number }[];
  orchardHarvests: { product: string; grade: string; quantity: number; batches: number }[];
}
interface CodReport {
  range: Range;
  summary: { expected: number; collected: number; refunded: number; pendingCount: number; pendingAmount: number; notCollectedCount: number; notCollectedAmount: number };
  byStatus: { status: string; count: number; amount: number }[];
  byDeliveryStaff: { staffId: number; name: string; deliveries: number; collected: number }[];
  needsAttention: { orderId: number; orderNumber: string; customerName: string; orderStatus: string; amount: number; paymentStatus: string; notes: string | null; placedAt: string }[];
}
interface WholesaleReport {
  range: Range;
  summary: { revenue: number; orders: number; activeBuyers: number; quantity: number };
  byCustomer: { userId: number; businessName: string | null; contactName: string; orders: number; revenue: number; lastOrderAt: string }[];
  byProduct: { name: string; unit: string; quantity: number; revenue: number; averagePrice: number }[];
}
interface ExpenseReport {
  range: Range;
  summary: { sales: number; purchases: number; expenses: number; grossMarginEstimate: number };
  byCategory: { category: string; total: number }[];
}

type Tab = 'sales' | 'products' | 'inventory' | 'procurement' | 'cod' | 'wholesale' | 'expenses';
const TABS: { id: Tab; label: string; hint: string }[] = [
  { id: 'sales', label: 'Sales', hint: 'Revenue from orders that were not cancelled or returned. Defaults to the last 30 days.' },
  { id: 'products', label: 'Products', hint: 'What sold and how much it earned. Defaults to the last 30 days.' },
  { id: 'inventory', label: 'Inventory', hint: 'Current stock, value and how long it will last at the last 30 days’ sales rate.' },
  { id: 'procurement', label: 'Procurement', hint: 'Purchases from suppliers and orchard harvests. Defaults to the last 90 days.' },
  { id: 'cod', label: 'Cash on delivery', hint: 'Cash expected, collected and still outstanding. Defaults to the last 30 days.' },
  { id: 'wholesale', label: 'Wholesale', hint: 'Wholesale buyers and products. Defaults to the last 90 days.' },
  { id: 'expenses', label: 'Expenses', hint: 'Expenses by category against sales and purchases. Defaults to the last 30 days.' },
];

interface Filters { from: string; to: string; period: Period; channel: '' | 'retail' | 'wholesale' }

// ------------------------------------------------------------------ CSV helpers
type Cell = string | number | boolean | null | undefined;
function toCsv(header: string[], rows: Cell[][]) {
  const esc = (v: Cell) => {
    const s = v == null ? '' : String(v);
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [header, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
}
function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

interface Col<T> {
  label: string;
  /** Raw value written to the CSV. */
  csv: (r: T) => Cell;
  /** Optional formatted cell; defaults to the CSV value. */
  render?: (r: T) => ReactNode;
  num?: boolean;
}

function ReportTable<T>({ title, file, cols, rows, empty = 'No data for this period.' }: { title: string; file: string; cols: Col<T>[]; rows: T[]; empty?: string }) {
  return (
    <section className="mb-4">
      <div className="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-2">
        <h2 className="h5 mb-0">{title}</h2>
        <button
          type="button"
          className="btn btn-sm btn-outline-secondary"
          disabled={!rows.length}
          onClick={() => downloadCsv(`${file}.csv`, toCsv(cols.map((c) => c.label), rows.map((r) => cols.map((c) => c.csv(r)))))}
        >
          Download CSV
        </button>
      </div>
      {rows.length === 0 ? (
        <div className="fb-panel text-muted-fb">{empty}</div>
      ) : (
        <div className="fb-table table-responsive">
          <table className="table">
            <thead>
              <tr>
                {cols.map((c) => (
                  <th key={c.label} className={c.num ? 'num' : undefined}>{c.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i}>
                  {cols.map((c) => (
                    <td key={c.label} className={c.num ? 'num' : undefined}>{c.render ? c.render(r) : (c.csv(r) ?? '—')}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Stats({ items }: { items: { label: string; value: ReactNode; sub?: ReactNode; alert?: boolean }[] }) {
  return (
    <div className="row g-3 mb-4">
      {items.map((s) => (
        <div key={s.label} className="col-6 col-lg-3">
          <StatCard {...s} />
        </div>
      ))}
    </div>
  );
}

function Chart({ title, data, format = formatPriceWhole }: { title: string; data: { label: string; value: number }[]; format?: (n: number) => string }) {
  if (!data.some((d) => d.value > 0)) return null;
  return (
    <section className="fb-panel mb-4">
      <h2 className="h5">{title}</h2>
      <BarChart data={data} label={title} format={format} />
    </section>
  );
}

function RangeNote({ range }: { range?: Range }) {
  if (!range) return null;
  return <p className="small text-muted-fb mb-3">Showing {formatDate(range.from)} to {formatDate(range.to)}.</p>;
}

/** Runs a report request and renders loading / error states around it. */
function useReport<T>(path: string, query: Record<string, string>) {
  return useApi<T>(path, query);
}
function ReportState({ loading, error, reload, hasData }: { loading: boolean; error: string | null; reload: () => void; hasData: boolean }) {
  return (
    <>
      {error && <ErrorAlert message={error} onRetry={reload} />}
      {loading && !hasData && <Loading label="Loading report…" />}
    </>
  );
}

const periodLabel = (p: string, period: Period) => {
  if (period === 'monthly') return new Date(`${p}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
  const d = new Date(`${p}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return period === 'weekly' ? `Week of ${d}` : d;
};
const rangeSlug = (r?: Range) => (r ? `${r.from}_to_${r.to}` : 'report');

// ------------------------------------------------------------------ page
export default function ReportsPage() {
  const [tab, setTab] = useState<Tab>('sales');
  const [f, setF] = useState<Filters>({ from: '', to: '', period: 'daily', channel: '' });
  const current = TABS.find((t) => t.id === tab)!;
  const dated = tab !== 'inventory';
  const invalidRange = !!(f.from && f.to && f.from > f.to);
  const query: Record<string, string> = {};
  if (dated) {
    if (f.from) query.from = f.from;
    if (f.to) query.to = f.to;
  }
  if (tab === 'sales') query.period = f.period;
  if ((tab === 'sales' || tab === 'products') && f.channel) query.channel = f.channel;

  return (
    <>
      <AdminPageHead title="Reports" description="Sales, stock, purchasing and cash figures. Download any table as CSV." />
      <div className="btn-group flex-wrap mb-3" role="group" aria-label="Report">
        {TABS.map((t) => (
          <button key={t.id} type="button" className={`btn btn-sm ${tab === t.id ? 'btn-primary' : 'btn-outline-secondary'}`} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <p className="text-muted-fb small">{current.hint}</p>

      {dated && (
        <div className="fb-filters align-items-center">
          {dated && (
            <>
              <div className="d-flex align-items-center gap-1">
                <label htmlFor="rep-from" className="small text-muted-fb">From</label>
                <input id="rep-from" type="date" className="form-control" value={f.from} max={f.to || undefined} onChange={(e) => setF({ ...f, from: e.target.value })} />
              </div>
              <div className="d-flex align-items-center gap-1">
                <label htmlFor="rep-to" className="small text-muted-fb">To</label>
                <input id="rep-to" type="date" className="form-control" value={f.to} min={f.from || undefined} onChange={(e) => setF({ ...f, to: e.target.value })} />
              </div>
            </>
          )}
          {tab === 'sales' && (
            <div className="btn-group" role="group" aria-label="Group by">
              {(['daily', 'weekly', 'monthly'] as Period[]).map((p) => (
                <button key={p} type="button" className={`btn btn-sm ${f.period === p ? 'btn-primary' : 'btn-outline-secondary'}`} aria-pressed={f.period === p} onClick={() => setF({ ...f, period: p })}>
                  {humanize(p)}
                </button>
              ))}
            </div>
          )}
          {(tab === 'sales' || tab === 'products') && (
            <select className="form-select" aria-label="Channel" value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value as Filters['channel'] })}>
              <option value="">Retail and wholesale</option>
              <option value="retail">Retail only</option>
              <option value="wholesale">Wholesale only</option>
            </select>
          )}
          {(f.from || f.to || f.channel) && (
            <button type="button" className="btn btn-link btn-sm" onClick={() => setF({ ...f, from: '', to: '', channel: '' })}>
              Reset
            </button>
          )}
        </div>
      )}

      {invalidRange ? (
        <div className="alert alert-warning">The start date must be on or before the end date.</div>
      ) : (
        <>
          {tab === 'sales' && <SalesTab query={query} />}
          {tab === 'products' && <ProductsTab query={query} />}
          {tab === 'inventory' && <InventoryTab />}
          {tab === 'procurement' && <ProcurementTab query={query} />}
          {tab === 'cod' && <CodTab query={query} />}
          {tab === 'wholesale' && <WholesaleTab query={query} />}
          {tab === 'expenses' && <ExpensesTab query={query} />}
        </>
      )}
    </>
  );
}

// ------------------------------------------------------------------ tabs
function SalesTab({ query }: { query: Record<string, string> }) {
  const { data, error, loading, reload } = useReport<SalesReport>('/admin/reports/sales', query);
  const period = data?.range.period ?? 'daily';
  return (
    <>
      <ReportState loading={loading} error={error} reload={reload} hasData={!!data} />
      {data && (
        <>
          <RangeNote range={data.range} />
          <Stats
            items={[
              { label: 'Sales', value: formatPriceWhole(data.summary.totalSales) },
              { label: 'Orders', value: formatNumber(data.summary.totalOrders) },
              { label: 'Average order', value: formatPrice(data.summary.averageOrderValue) },
              { label: 'Cancelled or returned', value: formatNumber(data.summary.cancelledOrReturnedOrders), sub: `${formatPrice(data.summary.cancelledOrReturnedValue)} not counted` },
            ]}
          />
          {data.data.length === 0 ? (
            <div className="fb-panel"><EmptyState title="No sales in this period">Try a wider date range.</EmptyState></div>
          ) : (
            <>
              <Chart title={`${humanize(period)} sales`} data={data.data.map((d) => ({ label: periodLabel(d.period, period), value: d.sales }))} />
              <ReportTable
                title="Sales by period"
                file={`sales-${period}-${rangeSlug(data.range)}`}
                rows={data.data}
                cols={[
                  { label: 'Period', csv: (r) => r.period, render: (r) => periodLabel(r.period, period) },
                  { label: 'Orders', csv: (r) => r.orders, num: true },
                  { label: 'Sales', csv: (r) => r.sales, render: (r) => formatPrice(r.sales), num: true },
                  { label: 'Retail', csv: (r) => r.retailSales, render: (r) => formatPrice(r.retailSales), num: true },
                  { label: 'Wholesale', csv: (r) => r.wholesaleSales, render: (r) => formatPrice(r.wholesaleSales), num: true },
                  { label: 'Delivery fees', csv: (r) => r.deliveryFees, render: (r) => formatPrice(r.deliveryFees), num: true },
                  { label: 'Average order', csv: (r) => r.averageOrderValue, render: (r) => formatPrice(r.averageOrderValue), num: true },
                ]}
              />
            </>
          )}
        </>
      )}
    </>
  );
}

function ProductsTab({ query }: { query: Record<string, string> }) {
  const { data, error, loading, reload } = useReport<ProductReport>('/admin/reports/products', query);
  return (
    <>
      <ReportState loading={loading} error={error} reload={reload} hasData={!!data} />
      {data && (
        <>
          <RangeNote range={data.range} />
          {data.data.length === 0 ? (
            <div className="fb-panel"><EmptyState title="No products sold in this period">Try a wider date range.</EmptyState></div>
          ) : (
            <>
              <Stats
                items={[
                  { label: 'Products sold', value: formatNumber(data.data.length) },
                  { label: 'Revenue', value: formatPriceWhole(data.data.reduce((s, r) => s + r.revenue, 0)) },
                  { label: 'Top seller', value: <span className="fs-6">{data.data[0].name}</span>, sub: formatPrice(data.data[0].revenue) },
                ]}
              />
              <Chart title="Top 10 products by revenue" data={data.data.slice(0, 10).map((r) => ({ label: r.name.length > 14 ? `${r.name.slice(0, 13)}…` : r.name, value: r.revenue }))} />
              <ReportTable
                title="Product sales"
                file={`product-sales-${rangeSlug(data.range)}`}
                rows={data.data}
                cols={[
                  { label: 'Product', csv: (r) => r.name },
                  { label: 'SKU', csv: (r) => r.sku },
                  { label: 'Category', csv: (r) => r.category ?? '' },
                  { label: 'Source', csv: (r) => r.sourceType, render: (r) => humanize(r.sourceType) },
                  { label: 'Quantity', csv: (r) => r.quantity, render: (r) => formatQty(r.quantity, r.unit), num: true },
                  { label: 'Unit', csv: (r) => r.unit },
                  { label: 'Orders', csv: (r) => r.orders, num: true },
                  { label: 'Average price', csv: (r) => r.averagePrice, render: (r) => formatPrice(r.averagePrice), num: true },
                  { label: 'Revenue', csv: (r) => r.revenue, render: (r) => formatPrice(r.revenue), num: true },
                ]}
              />
            </>
          )}
        </>
      )}
    </>
  );
}

function InventoryTab() {
  const { data, error, loading, reload } = useReport<InventoryReport>('/admin/reports/inventory', {});
  const [lowOnly, setLowOnly] = useState(false);
  const rows = data ? (lowOnly ? data.data.filter((r) => r.isLowStock) : data.data) : [];
  return (
    <>
      <ReportState loading={loading} error={error} reload={reload} hasData={!!data} />
      {data && (
        <>
          <Stats
            items={[
              { label: 'Products', value: formatNumber(data.summary.products) },
              { label: 'Low stock', value: formatNumber(data.summary.lowStock), alert: data.summary.lowStock > 0 },
              { label: 'Stock value at cost', value: formatPriceWhole(data.summary.stockValueAtCost) },
              { label: 'Stock value at retail', value: formatPriceWhole(data.summary.stockValueAtRetail), sub: `Orchard stock ${formatNumber(data.summary.orchardStock, 1)} units` },
            ]}
          />
          <div className="form-check mb-2">
            <input id="low-only" type="checkbox" className="form-check-input" checked={lowOnly} onChange={(e) => setLowOnly(e.target.checked)} />
            <label htmlFor="low-only" className="form-check-label">Show low stock only</label>
          </div>
          <ReportTable
            title="Stock by product"
            file={`inventory-${new Date().toISOString().slice(0, 10)}${lowOnly ? '-low-stock' : ''}`}
            rows={rows}
            empty={lowOnly ? 'No products are low on stock.' : 'No products yet.'}
            cols={[
              { label: 'Product', csv: (r) => r.name },
              { label: 'SKU', csv: (r) => r.sku },
              { label: 'Category', csv: (r) => r.category },
              { label: 'Source', csv: (r) => r.sourceType, render: (r) => humanize(r.sourceType) },
              { label: 'On hand', csv: (r) => r.quantityOnHand, render: (r) => <span className={r.isLowStock ? 'text-danger fw-semibold' : undefined}>{formatQty(r.quantityOnHand, r.unit)}</span>, num: true },
              { label: 'Threshold', csv: (r) => r.lowStockThreshold, render: (r) => formatQty(r.lowStockThreshold, r.unit), num: true },
              { label: 'Unit', csv: (r) => r.unit },
              { label: 'Low stock', csv: (r) => (r.isLowStock ? 'Yes' : 'No'), render: (r) => (r.isLowStock ? <StatusBadge status="failed" label="Low" /> : '—') },
              { label: 'Sold, 30 days', csv: (r) => r.soldLast30Days, render: (r) => formatQty(r.soldLast30Days, r.unit), num: true },
              { label: 'Spoiled, 30 days', csv: (r) => r.spoiledLast30Days, render: (r) => formatQty(r.spoiledLast30Days, r.unit), num: true },
              { label: 'Days of cover', csv: (r) => r.daysOfCover, render: (r) => (r.daysOfCover == null ? '—' : formatNumber(r.daysOfCover)), num: true },
              { label: 'Next expiry', csv: (r) => (r.nextExpiry ? String(r.nextExpiry).slice(0, 10) : ''), render: (r) => formatDate(r.nextExpiry) },
              { label: 'Value at cost', csv: (r) => r.stockValueAtCost, render: (r) => formatPrice(r.stockValueAtCost), num: true },
              { label: 'Value at retail', csv: (r) => r.stockValueAtRetail, render: (r) => formatPrice(r.stockValueAtRetail), num: true },
            ]}
          />
        </>
      )}
    </>
  );
}

function ProcurementTab({ query }: { query: Record<string, string> }) {
  const { data, error, loading, reload } = useReport<ProcurementReport>('/admin/reports/procurement', query);
  return (
    <>
      <ReportState loading={loading} error={error} reload={reload} hasData={!!data} />
      {data && (
        <>
          <RangeNote range={data.range} />
          <Stats
            items={[
              { label: 'Purchases', value: formatPriceWhole(data.summary.totalPurchases) },
              { label: 'Paid to suppliers', value: formatPriceWhole(data.summary.totalPaid) },
              { label: 'Outstanding', value: formatPriceWhole(data.summary.outstanding), alert: data.summary.outstanding > 0 },
              { label: 'Orchard harvest', value: formatNumber(data.summary.orchardHarvestQuantity, 1), sub: 'Units harvested' },
            ]}
          />
          <Chart title="Purchases by supplier" data={data.bySupplier.map((s) => ({ label: s.name.length > 14 ? `${s.name.slice(0, 13)}…` : s.name, value: s.totalCost }))} />
          <ReportTable
            title="By supplier"
            file={`procurement-suppliers-${rangeSlug(data.range)}`}
            rows={data.bySupplier}
            empty="No purchase orders in this period."
            cols={[
              { label: 'Supplier', csv: (r) => r.name },
              { label: 'Orders', csv: (r) => r.orders, num: true },
              { label: 'Total cost', csv: (r) => r.totalCost, render: (r) => formatPrice(r.totalCost), num: true },
              { label: 'Paid', csv: (r) => r.amountPaid, render: (r) => formatPrice(r.amountPaid), num: true },
              { label: 'Outstanding', csv: (r) => r.outstanding, render: (r) => <span className={r.outstanding > 0 ? 'text-danger' : undefined}>{formatPrice(r.outstanding)}</span>, num: true },
            ]}
          />
          <ReportTable
            title="By product"
            file={`procurement-products-${rangeSlug(data.range)}`}
            rows={data.byProduct}
            empty="No products purchased in this period."
            cols={[
              { label: 'Product', csv: (r) => r.name },
              { label: 'Quantity', csv: (r) => r.quantity, render: (r) => formatQty(r.quantity, r.unit), num: true },
              { label: 'Unit', csv: (r) => r.unit },
              { label: 'Average unit cost', csv: (r) => r.averageUnitCost, render: (r) => formatPrice(r.averageUnitCost), num: true },
              { label: 'Total cost', csv: (r) => r.totalCost, render: (r) => formatPrice(r.totalCost), num: true },
            ]}
          />
          <ReportTable
            title="Orchard harvests"
            file={`orchard-harvests-${rangeSlug(data.range)}`}
            rows={data.orchardHarvests}
            empty="No harvests recorded in this period."
            cols={[
              { label: 'Product', csv: (r) => r.product },
              { label: 'Grade', csv: (r) => r.grade },
              { label: 'Batches', csv: (r) => r.batches, num: true },
              { label: 'Quantity', csv: (r) => r.quantity, render: (r) => formatNumber(r.quantity, 3), num: true },
            ]}
          />
        </>
      )}
    </>
  );
}

function CodTab({ query }: { query: Record<string, string> }) {
  const { data, error, loading, reload } = useReport<CodReport>('/admin/reports/cod', query);
  return (
    <>
      <ReportState loading={loading} error={error} reload={reload} hasData={!!data} />
      {data && (
        <>
          <RangeNote range={data.range} />
          <Stats
            items={[
              { label: 'Expected', value: formatPriceWhole(data.summary.expected), sub: 'Cash-on-delivery orders placed' },
              { label: 'Collected', value: formatPriceWhole(data.summary.collected), sub: `${formatPrice(data.summary.refunded)} refunded` },
              { label: 'Awaiting collection', value: formatPriceWhole(data.summary.pendingAmount), sub: `${data.summary.pendingCount} orders` },
              { label: 'Not collected', value: formatPriceWhole(data.summary.notCollectedAmount), sub: `${data.summary.notCollectedCount} orders`, alert: data.summary.notCollectedCount > 0 },
            ]}
          />
          <ReportTable
            title="By payment status"
            file={`cod-status-${rangeSlug(data.range)}`}
            rows={data.byStatus}
            cols={[
              { label: 'Status', csv: (r) => r.status, render: (r) => <StatusBadge status={r.status} label={PAYMENT_STATUS_LABEL[r.status as PaymentStatus]} /> },
              { label: 'Orders', csv: (r) => r.count, num: true },
              { label: 'Amount', csv: (r) => r.amount, render: (r) => formatPrice(r.amount), num: true },
            ]}
          />
          <ReportTable
            title="Collected by delivery staff"
            file={`cod-staff-${rangeSlug(data.range)}`}
            rows={data.byDeliveryStaff}
            empty="No cash collected in this period."
            cols={[
              { label: 'Staff member', csv: (r) => r.name },
              { label: 'Deliveries', csv: (r) => r.deliveries, num: true },
              { label: 'Collected', csv: (r) => r.collected, render: (r) => formatPrice(r.collected), num: true },
            ]}
          />
          <ReportTable
            title="Needs attention"
            file="cod-needs-attention"
            rows={data.needsAttention}
            empty="Every dispatched or delivered order has its cash accounted for."
            cols={[
              { label: 'Order', csv: (r) => r.orderNumber, render: (r) => <Link href={`/admin/orders/${r.orderId}`}>{r.orderNumber}</Link> },
              { label: 'Placed', csv: (r) => r.placedAt, render: (r) => formatDate(r.placedAt) },
              { label: 'Customer', csv: (r) => r.customerName },
              { label: 'Order status', csv: (r) => r.orderStatus, render: (r) => <StatusBadge status={r.orderStatus} label={ORDER_STATUS_LABEL[r.orderStatus as OrderStatus]} /> },
              { label: 'Payment', csv: (r) => r.paymentStatus, render: (r) => <StatusBadge status={r.paymentStatus} label={PAYMENT_STATUS_LABEL[r.paymentStatus as PaymentStatus]} /> },
              { label: 'Notes', csv: (r) => r.notes ?? '', render: (r) => <span className="small">{r.notes ?? '—'}</span> },
              { label: 'Amount', csv: (r) => r.amount, render: (r) => formatPrice(r.amount), num: true },
            ]}
          />
        </>
      )}
    </>
  );
}

function WholesaleTab({ query }: { query: Record<string, string> }) {
  const { data, error, loading, reload } = useReport<WholesaleReport>('/admin/reports/wholesale', query);
  return (
    <>
      <ReportState loading={loading} error={error} reload={reload} hasData={!!data} />
      {data && (
        <>
          <RangeNote range={data.range} />
          <Stats
            items={[
              { label: 'Wholesale revenue', value: formatPriceWhole(data.summary.revenue) },
              { label: 'Orders', value: formatNumber(data.summary.orders) },
              { label: 'Active buyers', value: formatNumber(data.summary.activeBuyers) },
              { label: 'Quantity sold', value: formatNumber(data.summary.quantity, 1), sub: 'Across all units' },
            ]}
          />
          <Chart title="Revenue by buyer" data={data.byCustomer.map((c) => { const n = c.businessName ?? c.contactName; return { label: n.length > 14 ? `${n.slice(0, 13)}…` : n, value: c.revenue }; })} />
          <ReportTable
            title="By buyer"
            file={`wholesale-buyers-${rangeSlug(data.range)}`}
            rows={data.byCustomer}
            empty="No wholesale orders in this period."
            cols={[
              { label: 'Business', csv: (r) => r.businessName ?? '', render: (r) => <Link href={`/admin/customers/${r.userId}`}>{r.businessName ?? r.contactName}</Link> },
              { label: 'Contact', csv: (r) => r.contactName },
              { label: 'Orders', csv: (r) => r.orders, num: true },
              { label: 'Last order', csv: (r) => r.lastOrderAt, render: (r) => formatDate(r.lastOrderAt) },
              { label: 'Revenue', csv: (r) => r.revenue, render: (r) => formatPrice(r.revenue), num: true },
            ]}
          />
          <ReportTable
            title="By product"
            file={`wholesale-products-${rangeSlug(data.range)}`}
            rows={data.byProduct}
            empty="No wholesale products sold in this period."
            cols={[
              { label: 'Product', csv: (r) => r.name },
              { label: 'Quantity', csv: (r) => r.quantity, render: (r) => formatQty(r.quantity, r.unit), num: true },
              { label: 'Unit', csv: (r) => r.unit },
              { label: 'Average price', csv: (r) => r.averagePrice, render: (r) => formatPrice(r.averagePrice), num: true },
              { label: 'Revenue', csv: (r) => r.revenue, render: (r) => formatPrice(r.revenue), num: true },
            ]}
          />
        </>
      )}
    </>
  );
}

function ExpensesTab({ query }: { query: Record<string, string> }) {
  const { data, error, loading, reload } = useReport<ExpenseReport>('/admin/reports/expenses', query);
  return (
    <>
      <ReportState loading={loading} error={error} reload={reload} hasData={!!data} />
      {data && (
        <>
          <RangeNote range={data.range} />
          <Stats
            items={[
              { label: 'Sales', value: formatPriceWhole(data.summary.sales) },
              { label: 'Purchases', value: formatPriceWhole(data.summary.purchases) },
              { label: 'Expenses', value: formatPriceWhole(data.summary.expenses) },
              {
                label: 'Margin estimate',
                value: formatPriceWhole(data.summary.grossMarginEstimate),
                sub: 'Sales minus purchases and expenses',
                alert: data.summary.grossMarginEstimate < 0,
              },
            ]}
          />
          <Chart title="Expenses by category" data={data.byCategory.map((c) => ({ label: humanize(c.category), value: c.total }))} />
          <ReportTable
            title="By category"
            file={`expenses-${rangeSlug(data.range)}`}
            rows={data.byCategory}
            empty="No expenses recorded in this period."
            cols={[
              { label: 'Category', csv: (r) => r.category, render: (r) => humanize(r.category) },
              {
                label: 'Share',
                csv: (r) => (data.summary.expenses ? Math.round((r.total / data.summary.expenses) * 1000) / 10 : 0),
                render: (r) => `${data.summary.expenses ? formatNumber((r.total / data.summary.expenses) * 100, 1) : 0}%`,
                num: true,
              },
              { label: 'Total', csv: (r) => r.total, render: (r) => formatPrice(r.total), num: true },
            ]}
          />
        </>
      )}
    </>
  );
}
