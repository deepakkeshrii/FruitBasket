'use client';

import { useRealtime } from '@/features/realtime/RealtimeProvider';
import Link from 'next/link';
import { AdminPageHead, Can, StatCard } from '@/components/admin/AdminShell';
import { BarChart } from '@/components/admin/BarChart';
import { EmptyState, ErrorAlert, Loading, StatusBadge } from '@/components/common/Feedback';
import { useApi } from '@/hooks/useApi';
import { formatDate, formatNumber, formatPrice, formatPriceWhole, formatQty, ORDER_STATUS_LABEL, PAYMENT_STATUS_LABEL } from '@/lib/utils/format';
import type { OrderStatus, OrderSummary, PaymentStatus } from '@/types';

interface Dashboard {
  totals: {
    totalSales: number;
    totalOrders: number;
    totalCustomers: number;
    totalProducts: number;
    pendingOrders: number;
    todayOrders: number;
    todaySales: number;
    monthOrders: number;
    monthSales: number;
    lowStockCount: number;
    pendingWholesaleApplications: number;
    pendingReviews: number;
    codOutstanding: number;
  };
  salesLast14Days: { date: string; sales: number; orders: number }[];
  monthlySales: { month: string; sales: number; orders: number }[];
  ordersByStatus: Record<string, number>;
  lowStock: { productId: number; name: string; unit: string; quantityOnHand: number; lowStockThreshold: number }[];
  recentOrders: OrderSummary[];
}

const shortDay = (iso: string) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
const shortMonth = (ym: string) => new Date(`${ym}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });

export default function DashboardPage() {
  const { data, error, loading, reload } = useApi<Dashboard>('/admin/dashboard');
  useRealtime(['order.created', 'order.updated', 'stock.low', 'review.created', 'wholesale.application', 'return.requested'], () => void reload());

  return (
    <>
      <AdminPageHead
        title="Dashboard"
        description="Today at a glance: sales, orders waiting on you and stock running low."
        actions={
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => reload()} disabled={loading}>
            Refresh
          </button>
        }
      />
      {error && <ErrorAlert message={error} onRetry={reload} />}
      {loading && !data && <Loading label="Loading dashboard…" />}
      {data && <DashboardBody d={data} />}
    </>
  );
}

function DashboardBody({ d }: { d: Dashboard }) {
  const t = d.totals;
  const statuses = Object.entries(d.ordersByStatus).sort((a, b) => b[1] - a[1]);
  return (
    <>
      <div className="row g-3 mb-4">
        <div className="col-6 col-lg-3">
          <StatCard label="Sales today" value={formatPriceWhole(t.todaySales)} sub={`${t.todayOrders} ${t.todayOrders === 1 ? 'order' : 'orders'}`} />
        </div>
        <div className="col-6 col-lg-3">
          <StatCard label="Sales this month" value={formatPriceWhole(t.monthSales)} sub={`${t.monthOrders} orders`} />
        </div>
        <div className="col-6 col-lg-3">
          <Link href="/admin/orders" className="text-decoration-none d-block h-100">
            <StatCard label="Orders to process" value={formatNumber(t.pendingOrders)} sub="Placed, confirmed, preparing or packed" alert={t.pendingOrders > 0} />
          </Link>
        </div>
        <div className="col-6 col-lg-3">
          <StatCard label="Low stock products" value={formatNumber(t.lowStockCount)} sub="At or below threshold" alert={t.lowStockCount > 0} />
        </div>
        <div className="col-6 col-lg-3">
          <StatCard label="Cash on delivery due" value={formatPriceWhole(t.codOutstanding)} sub="Not yet collected" />
        </div>
        <div className="col-6 col-lg-3">
          <Link href="/admin/wholesale" className="text-decoration-none d-block h-100">
            <StatCard label="Wholesale applications" value={formatNumber(t.pendingWholesaleApplications)} sub="Waiting for review" alert={t.pendingWholesaleApplications > 0} />
          </Link>
        </div>
        <div className="col-6 col-lg-3">
          <Link href="/admin/reviews" className="text-decoration-none d-block h-100">
            <StatCard label="Reviews to approve" value={formatNumber(t.pendingReviews)} sub="Waiting for a decision" alert={t.pendingReviews > 0} />
          </Link>
        </div>
        <div className="col-6 col-lg-3">
          <StatCard label="Customers" value={formatNumber(t.totalCustomers)} sub={`${formatNumber(t.totalProducts)} active products`} />
        </div>
        <div className="col-6 col-lg-3">
          <StatCard label="All-time sales" value={formatPriceWhole(t.totalSales)} sub={`${formatNumber(t.totalOrders)} orders`} />
        </div>
      </div>

      <div className="row g-3 mb-4">
        <div className="col-lg-8">
          <section className="fb-panel h-100">
            <h2 className="h5">Sales, last 14 days</h2>
            {d.salesLast14Days.some((x) => x.sales > 0) ? (
              <BarChart data={d.salesLast14Days.map((x) => ({ label: shortDay(x.date), value: x.sales }))} label="Daily sales over the last 14 days" format={formatPriceWhole} />
            ) : (
              <p className="text-muted-fb mb-0">No sales in the last 14 days.</p>
            )}
          </section>
        </div>
        <div className="col-lg-4">
          <section className="fb-panel h-100">
            <h2 className="h5">Orders by status</h2>
            {statuses.length === 0 ? (
              <p className="text-muted-fb mb-0">No orders yet.</p>
            ) : (
              <ul className="list-unstyled mb-0">
                {statuses.map(([s, n]) => (
                  <li key={s} className="d-flex justify-content-between align-items-center py-1">
                    <Link href={`/admin/orders?status=${s}`} className="text-decoration-none">
                      <StatusBadge status={s} label={ORDER_STATUS_LABEL[s as OrderStatus]} />
                    </Link>
                    <strong>{formatNumber(n)}</strong>
                  </li>
                ))}
              </ul>
            )}
            {d.monthlySales.length > 0 && (
              <>
                <h3 className="h6 mt-4">Monthly sales</h3>
                <BarChart data={d.monthlySales.map((m) => ({ label: shortMonth(m.month), value: m.sales }))} label="Sales by month" format={formatPriceWhole} height={180} />
              </>
            )}
          </section>
        </div>
      </div>

      <div className="row g-3">
        <div className="col-xl-8">
          <section>
            <div className="d-flex justify-content-between align-items-center mb-2">
              <h2 className="h5 mb-0">Recent orders</h2>
              <Can any={['orders.view']}>
                <Link href="/admin/orders" className="small">View all orders</Link>
              </Can>
            </div>
            {d.recentOrders.length === 0 ? (
              <div className="fb-panel"><EmptyState title="No orders yet">New orders will show up here.</EmptyState></div>
            ) : (
              <div className="fb-table table-responsive">
                <table className="table table-hover">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Customer</th>
                      <th>Status</th>
                      <th>Payment</th>
                      <th className="num">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.recentOrders.map((o) => (
                      <tr key={o.id}>
                        <td>
                          <Link href={`/admin/orders/${o.id}`} className="fw-semibold">{o.orderNumber}</Link>
                          <div className="small text-muted-fb">{formatDate(o.placedAt, true)}</div>
                        </td>
                        <td>
                          {o.customerName}
                          {o.channel === 'wholesale' && <span className="ms-1 small text-muted-fb">(wholesale)</span>}
                        </td>
                        <td><StatusBadge status={o.status} label={ORDER_STATUS_LABEL[o.status]} /></td>
                        <td><StatusBadge status={o.paymentStatus} label={PAYMENT_STATUS_LABEL[o.paymentStatus as PaymentStatus]} /></td>
                        <td className="num">{formatPrice(o.grandTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
        <div className="col-xl-4">
          <section>
            <div className="d-flex justify-content-between align-items-center mb-2">
              <h2 className="h5 mb-0">Low stock</h2>
              <Can any={['inventory.view']}>
                <Link href="/admin/inventory" className="small">Open inventory</Link>
              </Can>
            </div>
            {d.lowStock.length === 0 ? (
              <div className="fb-panel text-muted-fb">Every product is above its low-stock threshold.</div>
            ) : (
              <div className="fb-table table-responsive">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th className="num">On hand</th>
                      <th className="num">Threshold</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.lowStock.map((p) => (
                      <tr key={p.productId}>
                        <td>{p.name}</td>
                        <td className="num text-danger fw-semibold">{formatQty(p.quantityOnHand, p.unit)}</td>
                        <td className="num">{formatQty(p.lowStockThreshold, p.unit)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
