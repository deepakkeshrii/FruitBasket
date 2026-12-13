import { notify } from '../realtime/notify.js';
import { reviewService } from './reviewService.js';
import { hub } from '../realtime/hub.js';
import type { Request } from 'express';
import type { z } from 'zod';
import { ROLES } from '../config/rbac.js';
import { execute, pool, queryOne, queryRows, withTransaction } from '../db/pool.js';
import { sessionRepository } from '../repositories/sessionRepository.js';
import { userRepository } from '../repositories/userRepository.js';
import { audit } from '../utils/audit.js';
import { badRequest, conflict, forbidden, notFound, unprocessable } from '../utils/errors.js';
import { escapeLike, pageMeta, round2, toPage } from '../utils/helpers.js';
import type {
  auditListQuery,
  customerListQuery,
  expenseListQuery,
  expenseSchema,
  reportRangeQuery,
  staffCreateSchema,
  staffUpdateSchema,
  wholesaleApplicationsQuery,
  wholesaleReviewSchema,
} from '../validators/operationsValidators.js';
import { hashPassword } from './authService.js';
import { inventoryService } from './inventoryService.js';
import { orderService } from './orderService.js';

/** Orders that count as revenue. */
const SALE = "o.status NOT IN ('cancelled','returned')";

function defaultRange(from?: string, to?: string, days = 30) {
  const end = to ?? new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
  const start = from ?? new Date(new Date(`${end}T00:00:00Z`).getTime() - (days - 1) * 86400_000).toISOString().slice(0, 10);
  if (start > end) throw badRequest('"from" must be on or before "to".');
  return { from: start, to: end, fromTs: `${start} 00:00:00`, toTs: `${end} 23:59:59` };
}

export const adminService = {
  // ---------------------------------------------------------------- dashboard
  async dashboard() {
    const [totals, today, month, pending, lowStock, recent, daily, statusCounts, pendingWholesale, cod] = await Promise.all([
      queryOne<{ sales: number; orders: number; customers: number; products: number }>(
        pool,
        `SELECT (SELECT COALESCE(SUM(grand_total), 0) FROM orders o WHERE ${SALE}) AS sales,
                (SELECT COUNT(*) FROM orders) AS orders,
                (SELECT COUNT(DISTINCT ur.user_id) FROM user_roles ur JOIN roles r ON r.id = ur.role_id
                  WHERE r.code IN ('retail_customer','wholesale_customer')) AS customers,
                (SELECT COUNT(*) FROM products WHERE is_active = 1) AS products`,
      ),
      queryOne<{ orders: number; sales: number }>(
        pool,
        `SELECT COUNT(*) AS orders, COALESCE(SUM(CASE WHEN ${SALE} THEN grand_total ELSE 0 END), 0) AS sales
           FROM orders o WHERE DATE(o.placed_at) = CURDATE()`,
      ),
      queryOne<{ orders: number; sales: number }>(
        pool,
        `SELECT COUNT(*) AS orders, COALESCE(SUM(CASE WHEN ${SALE} THEN grand_total ELSE 0 END), 0) AS sales
           FROM orders o WHERE o.placed_at >= DATE_FORMAT(CURDATE(), '%Y-%m-01')`,
      ),
      queryOne<{ n: number }>(pool, `SELECT COUNT(*) AS n FROM orders WHERE status IN ('pending','confirmed','processing','packed')`),
      inventoryService.lowStock(8),
      orderService.listAll({ page: 1, limit: 8 } as never),
      queryRows<{ day: string; sales: number; orders: number }>(
        pool,
        `SELECT DATE_FORMAT(o.placed_at, '%Y-%m-%d') AS day, COALESCE(SUM(o.grand_total), 0) AS sales, COUNT(*) AS orders
           FROM orders o WHERE ${SALE} AND o.placed_at >= DATE_SUB(CURDATE(), INTERVAL 13 DAY)
          GROUP BY day ORDER BY day`,
      ),
      queryRows<{ status: string; n: number }>(pool, 'SELECT status, COUNT(*) AS n FROM orders GROUP BY status'),
      queryOne<{ n: number }>(pool, `SELECT COUNT(*) AS n FROM wholesale_profiles WHERE status = 'pending'`),
      queryOne<{ outstanding: number }>(
        pool,
        `SELECT COALESCE(SUM(p.amount), 0) AS outstanding FROM payments p JOIN orders o ON o.id = p.order_id
          WHERE p.status = 'pending' AND o.status NOT IN ('cancelled','returned')`,
      ),
    ]);

    // Fill missing days with zero so the chart has a continuous 14-day axis.
    const byDay = new Map(daily.map((d) => [d.day, d]));
    const series = [];
    const todayStr = new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
    for (let i = 13; i >= 0; i--) {
      const day = new Date(new Date(`${todayStr}T00:00:00Z`).getTime() - i * 86400_000).toISOString().slice(0, 10);
      const d = byDay.get(day);
      series.push({ date: day, sales: Number(d?.sales ?? 0), orders: Number(d?.orders ?? 0) });
    }

    const monthly = await queryRows<{ month: string; sales: number; orders: number }>(
      pool,
      `SELECT DATE_FORMAT(o.placed_at, '%Y-%m') AS month, SUM(o.grand_total) AS sales, COUNT(*) AS orders
         FROM orders o WHERE ${SALE} AND o.placed_at >= DATE_SUB(DATE_FORMAT(CURDATE(), '%Y-%m-01'), INTERVAL 5 MONTH)
        GROUP BY month ORDER BY month`,
    );

    return {
      totals: {
        totalSales: Number(totals?.sales ?? 0),
        totalOrders: totals?.orders ?? 0,
        totalCustomers: totals?.customers ?? 0,
        totalProducts: totals?.products ?? 0,
        pendingOrders: pending?.n ?? 0,
        todayOrders: today?.orders ?? 0,
        todaySales: Number(today?.sales ?? 0),
        monthOrders: month?.orders ?? 0,
        monthSales: Number(month?.sales ?? 0),
        lowStockCount: lowStock.length,
        pendingWholesaleApplications: pendingWholesale?.n ?? 0,
        pendingReviews: await reviewService.pendingCount(),
        codOutstanding: Number(cod?.outstanding ?? 0),
      },
      salesLast14Days: series,
      monthlySales: monthly.map((m) => ({ month: m.month, sales: Number(m.sales), orders: m.orders })),
      ordersByStatus: Object.fromEntries(statusCounts.map((s) => [s.status, s.n])),
      lowStock: lowStock.map((l) => ({
        productId: l.product_id, name: l.name, unit: l.unit, quantityOnHand: Number(l.quantity_on_hand),
        lowStockThreshold: Number(l.low_stock_threshold),
      })),
      recentOrders: recent.data,
    };
  },

  // ---------------------------------------------------------------- reports
  async salesReport(q: z.infer<typeof reportRangeQuery>) {
    const r = defaultRange(q.from, q.to, q.period === 'monthly' ? 365 : q.period === 'weekly' ? 84 : 30);
    const bucket =
      q.period === 'monthly' ? "DATE_FORMAT(o.placed_at, '%Y-%m')"
        : q.period === 'weekly' ? "DATE_FORMAT(DATE_SUB(DATE(o.placed_at), INTERVAL WEEKDAY(o.placed_at) DAY), '%Y-%m-%d')"
          : "DATE_FORMAT(o.placed_at, '%Y-%m-%d')";
    const params: unknown[] = [r.fromTs, r.toTs];
    let channelSql = '';
    if (q.channel) {
      channelSql = 'AND o.channel = ?';
      params.push(q.channel);
    }
    const rows = await queryRows<{ bucket: string; orders: number; sales: number; delivery_fees: number; retail: number; wholesale: number; avg_order: number }>(
      pool,
      `SELECT ${bucket} AS bucket, COUNT(*) AS orders, SUM(o.grand_total) AS sales, SUM(o.delivery_fee) AS delivery_fees,
              SUM(CASE WHEN o.channel = 'retail' THEN o.grand_total ELSE 0 END) AS retail,
              SUM(CASE WHEN o.channel = 'wholesale' THEN o.grand_total ELSE 0 END) AS wholesale,
              AVG(o.grand_total) AS avg_order
         FROM orders o
        WHERE ${SALE} AND o.placed_at BETWEEN ? AND ? ${channelSql}
        GROUP BY bucket ORDER BY bucket`,
      params,
    );
    const cancelled = await queryOne<{ n: number; value: number }>(
      pool,
      `SELECT COUNT(*) AS n, COALESCE(SUM(grand_total), 0) AS value FROM orders o
        WHERE o.status IN ('cancelled','returned') AND o.placed_at BETWEEN ? AND ? ${channelSql}`,
      params,
    );
    const data = rows.map((x) => ({
      period: x.bucket, orders: x.orders, sales: Number(x.sales), deliveryFees: Number(x.delivery_fees),
      retailSales: Number(x.retail), wholesaleSales: Number(x.wholesale), averageOrderValue: round2(Number(x.avg_order)),
    }));
    const totalSales = round2(data.reduce((s, d) => s + d.sales, 0));
    const totalOrders = data.reduce((s, d) => s + d.orders, 0);
    return {
      range: { from: r.from, to: r.to, period: q.period },
      summary: {
        totalSales, totalOrders, averageOrderValue: totalOrders ? round2(totalSales / totalOrders) : 0,
        cancelledOrReturnedOrders: cancelled?.n ?? 0, cancelledOrReturnedValue: Number(cancelled?.value ?? 0),
      },
      data,
    };
  },

  async productSalesReport(q: z.infer<typeof reportRangeQuery>) {
    const r = defaultRange(q.from, q.to);
    const params: unknown[] = [r.fromTs, r.toTs];
    let channelSql = '';
    if (q.channel) {
      channelSql = 'AND o.channel = ?';
      params.push(q.channel);
    }
    const rows = await queryRows<Record<string, any>>(
      pool,
      `SELECT oi.product_id, oi.product_name, oi.sku, oi.unit, oi.source_type, c.name AS category,
              SUM(oi.quantity) AS quantity, SUM(oi.line_total) AS revenue, COUNT(DISTINCT oi.order_id) AS orders,
              AVG(oi.unit_price) AS avg_price
         FROM order_items oi JOIN orders o ON o.id = oi.order_id
         LEFT JOIN products p ON p.id = oi.product_id LEFT JOIN categories c ON c.id = p.category_id
        WHERE ${SALE} AND o.placed_at BETWEEN ? AND ? ${channelSql}
        GROUP BY oi.product_id, oi.product_name, oi.sku, oi.unit, oi.source_type, c.name
        ORDER BY revenue DESC`,
      params,
    );
    return {
      range: { from: r.from, to: r.to },
      data: rows.map((x) => ({
        productId: x.product_id, name: x.product_name, sku: x.sku, unit: x.unit, sourceType: x.source_type, category: x.category,
        quantity: Number(x.quantity), revenue: Number(x.revenue), orders: x.orders, averagePrice: round2(Number(x.avg_price)),
      })),
    };
  },

  async inventoryReport() {
    const rows = await queryRows<Record<string, any>>(
      pool,
      `SELECT p.id, p.name, p.sku, p.unit, p.source_type, p.price, c.name AS category,
              COALESCE(i.quantity_on_hand, 0) AS on_hand, COALESCE(i.low_stock_threshold, 0) AS threshold,
              (SELECT COALESCE(SUM(b.quantity_remaining * COALESCE(b.unit_cost, 0)), 0) FROM product_batches b WHERE b.product_id = p.id) AS cost_value,
              (SELECT COALESCE(SUM(-t.quantity_change), 0) FROM inventory_transactions t
                WHERE t.product_id = p.id AND t.type = 'sale' AND t.created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)) AS sold_30d,
              (SELECT COALESCE(SUM(-t.quantity_change), 0) FROM inventory_transactions t
                WHERE t.product_id = p.id AND t.type = 'spoilage' AND t.created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)) AS spoiled_30d,
              (SELECT MIN(b.expiry_date) FROM product_batches b WHERE b.product_id = p.id AND b.quantity_remaining > 0) AS next_expiry
         FROM products p JOIN categories c ON c.id = p.category_id LEFT JOIN inventory i ON i.product_id = p.id
        ORDER BY p.source_type, p.name`,
    );
    const data = rows.map((x) => ({
      productId: x.id, name: x.name, sku: x.sku, unit: x.unit, sourceType: x.source_type, category: x.category,
      quantityOnHand: Number(x.on_hand), lowStockThreshold: Number(x.threshold), isLowStock: Number(x.on_hand) <= Number(x.threshold),
      stockValueAtCost: Number(x.cost_value), stockValueAtRetail: round2(Number(x.on_hand) * x.price),
      soldLast30Days: Number(x.sold_30d), spoiledLast30Days: Number(x.spoiled_30d), nextExpiry: x.next_expiry,
      daysOfCover: Number(x.sold_30d) > 0 ? Math.round(Number(x.on_hand) / (Number(x.sold_30d) / 30)) : null,
    }));
    return {
      summary: {
        products: data.length,
        lowStock: data.filter((d) => d.isLowStock).length,
        stockValueAtCost: round2(data.reduce((s, d) => s + d.stockValueAtCost, 0)),
        stockValueAtRetail: round2(data.reduce((s, d) => s + d.stockValueAtRetail, 0)),
        orchardStock: round2(data.filter((d) => d.sourceType === 'orchard').reduce((s, d) => s + d.quantityOnHand, 0)),
      },
      data,
    };
  },

  async procurementReport(q: z.infer<typeof reportRangeQuery>) {
    const r = defaultRange(q.from, q.to, 90);
    const [bySupplier, byProduct, harvests] = await Promise.all([
      queryRows<Record<string, any>>(
        pool,
        `SELECT s.id, s.name, COUNT(po.id) AS orders, COALESCE(SUM(po.total_cost), 0) AS total, COALESCE(SUM(po.amount_paid), 0) AS paid
           FROM procurement_orders po JOIN suppliers s ON s.id = po.supplier_id
          WHERE po.status <> 'cancelled' AND po.order_date BETWEEN ? AND ?
          GROUP BY s.id, s.name ORDER BY total DESC`,
        [r.from, r.to],
      ),
      queryRows<Record<string, any>>(
        pool,
        `SELECT p.id, p.name, p.unit, SUM(pi.quantity) AS quantity, SUM(pi.line_total) AS cost, AVG(pi.unit_cost) AS avg_cost
           FROM procurement_items pi JOIN procurement_orders po ON po.id = pi.procurement_order_id JOIN products p ON p.id = pi.product_id
          WHERE po.status <> 'cancelled' AND po.order_date BETWEEN ? AND ?
          GROUP BY p.id, p.name, p.unit ORDER BY cost DESC`,
        [r.from, r.to],
      ),
      queryRows<Record<string, any>>(
        pool,
        `SELECT p.name, h.grade, SUM(h.quantity) AS quantity, COUNT(*) AS batches
           FROM orchard_harvests h JOIN products p ON p.id = h.product_id
          WHERE h.harvest_date BETWEEN ? AND ? GROUP BY p.name, h.grade ORDER BY p.name, h.grade`,
        [r.from, r.to],
      ),
    ]);
    const suppliers = bySupplier.map((s) => ({
      supplierId: s.id, name: s.name, orders: s.orders, totalCost: Number(s.total), amountPaid: Number(s.paid),
      outstanding: round2(Number(s.total) - Number(s.paid)),
    }));
    return {
      range: { from: r.from, to: r.to },
      summary: {
        totalPurchases: round2(suppliers.reduce((s, x) => s + x.totalCost, 0)),
        totalPaid: round2(suppliers.reduce((s, x) => s + x.amountPaid, 0)),
        outstanding: round2(suppliers.reduce((s, x) => s + x.outstanding, 0)),
        orchardHarvestQuantity: round2(harvests.reduce((s, h) => s + Number(h.quantity), 0)),
      },
      bySupplier: suppliers,
      byProduct: byProduct.map((p) => ({
        productId: p.id, name: p.name, unit: p.unit, quantity: Number(p.quantity), totalCost: Number(p.cost), averageUnitCost: round2(Number(p.avg_cost)),
      })),
      orchardHarvests: harvests.map((h) => ({ product: h.name, grade: h.grade, quantity: Number(h.quantity), batches: h.batches })),
    };
  },

  async codReport(q: z.infer<typeof reportRangeQuery>) {
    const r = defaultRange(q.from, q.to);
    const [summary, byStaff, outstanding] = await Promise.all([
      queryRows<{ status: string; n: number; amount: number; collected: number; refunded: number }>(
        pool,
        `SELECT p.status, COUNT(*) AS n, SUM(p.amount) AS amount, SUM(p.amount_collected) AS collected, SUM(p.amount_refunded) AS refunded
           FROM payments p JOIN orders o ON o.id = p.order_id
          WHERE p.method = 'cod' AND o.placed_at BETWEEN ? AND ? GROUP BY p.status`,
        [r.fromTs, r.toTs],
      ),
      queryRows<Record<string, any>>(
        pool,
        `SELECT u.id, u.full_name, COUNT(*) AS deliveries, SUM(p.amount_collected) AS collected
           FROM payments p JOIN users u ON u.id = p.collected_by
          WHERE p.status IN ('collected','refunded') AND p.collected_at BETWEEN ? AND ?
          GROUP BY u.id, u.full_name ORDER BY collected DESC`,
        [r.fromTs, r.toTs],
      ),
      queryRows<Record<string, any>>(
        pool,
        `SELECT o.id, o.order_number, o.customer_name, o.status, o.grand_total, o.placed_at, p.status AS payment_status, p.notes
           FROM payments p JOIN orders o ON o.id = p.order_id
          WHERE p.status IN ('pending','failed') AND o.status IN ('out_for_delivery','delivered')
          ORDER BY o.placed_at DESC LIMIT 50`,
      ),
    ]);
    const get = (s: string) => summary.find((x) => x.status === s);
    return {
      range: { from: r.from, to: r.to },
      summary: {
        expected: round2(summary.reduce((s, x) => s + Number(x.amount), 0)),
        collected: round2(summary.reduce((s, x) => s + Number(x.collected), 0)),
        refunded: round2(summary.reduce((s, x) => s + Number(x.refunded), 0)),
        pendingCount: get('pending')?.n ?? 0,
        pendingAmount: Number(get('pending')?.amount ?? 0),
        notCollectedCount: get('failed')?.n ?? 0,
        notCollectedAmount: Number(get('failed')?.amount ?? 0),
      },
      byStatus: summary.map((x) => ({ status: x.status, count: x.n, amount: Number(x.amount) })),
      byDeliveryStaff: byStaff.map((s) => ({ staffId: s.id, name: s.full_name, deliveries: s.deliveries, collected: Number(s.collected) })),
      needsAttention: outstanding.map((o) => ({
        orderId: o.id, orderNumber: o.order_number, customerName: o.customer_name, orderStatus: o.status, amount: o.grand_total,
        paymentStatus: o.payment_status, notes: o.notes, placedAt: o.placed_at,
      })),
    };
  },

  async wholesaleReport(q: z.infer<typeof reportRangeQuery>) {
    const r = defaultRange(q.from, q.to, 90);
    const [byCustomer, byProduct] = await Promise.all([
      queryRows<Record<string, any>>(
        pool,
        `SELECT u.id, wp.business_name, u.full_name, COUNT(o.id) AS orders, SUM(o.grand_total) AS revenue, MAX(o.placed_at) AS last_order
           FROM orders o JOIN users u ON u.id = o.user_id LEFT JOIN wholesale_profiles wp ON wp.user_id = u.id
          WHERE o.channel = 'wholesale' AND ${SALE} AND o.placed_at BETWEEN ? AND ?
          GROUP BY u.id, wp.business_name, u.full_name ORDER BY revenue DESC`,
        [r.fromTs, r.toTs],
      ),
      queryRows<Record<string, any>>(
        pool,
        `SELECT oi.product_name, oi.unit, SUM(oi.quantity) AS quantity, SUM(oi.line_total) AS revenue, AVG(oi.unit_price) AS avg_price
           FROM order_items oi JOIN orders o ON o.id = oi.order_id
          WHERE o.channel = 'wholesale' AND ${SALE} AND o.placed_at BETWEEN ? AND ?
          GROUP BY oi.product_name, oi.unit ORDER BY revenue DESC`,
        [r.fromTs, r.toTs],
      ),
    ]);
    const customers = byCustomer.map((c) => ({
      userId: c.id, businessName: c.business_name, contactName: c.full_name, orders: c.orders, revenue: Number(c.revenue), lastOrderAt: c.last_order,
    }));
    return {
      range: { from: r.from, to: r.to },
      summary: {
        revenue: round2(customers.reduce((s, c) => s + c.revenue, 0)),
        orders: customers.reduce((s, c) => s + c.orders, 0),
        activeBuyers: customers.length,
        quantity: round2(byProduct.reduce((s, p) => s + Number(p.quantity), 0)),
      },
      byCustomer: customers,
      byProduct: byProduct.map((p) => ({
        name: p.product_name, unit: p.unit, quantity: Number(p.quantity), revenue: Number(p.revenue), averagePrice: round2(Number(p.avg_price)),
      })),
    };
  },

  async expenseReport(q: z.infer<typeof reportRangeQuery>) {
    const r = defaultRange(q.from, q.to);
    const [byCategory, sales, purchases] = await Promise.all([
      queryRows<{ category: string; total: number }>(
        pool,
        'SELECT category, SUM(amount) AS total FROM expenses WHERE expense_date BETWEEN ? AND ? GROUP BY category ORDER BY total DESC',
        [r.from, r.to],
      ),
      queryOne<{ total: number }>(pool, `SELECT COALESCE(SUM(grand_total), 0) AS total FROM orders o WHERE ${SALE} AND o.placed_at BETWEEN ? AND ?`, [r.fromTs, r.toTs]),
      queryOne<{ total: number }>(
        pool,
        `SELECT COALESCE(SUM(total_cost), 0) AS total FROM procurement_orders WHERE status <> 'cancelled' AND order_date BETWEEN ? AND ?`,
        [r.from, r.to],
      ),
    ]);
    const expenses = round2(byCategory.reduce((s, c) => s + Number(c.total), 0));
    return {
      range: { from: r.from, to: r.to },
      summary: {
        sales: Number(sales?.total ?? 0),
        purchases: Number(purchases?.total ?? 0),
        expenses,
        grossMarginEstimate: round2(Number(sales?.total ?? 0) - Number(purchases?.total ?? 0) - expenses),
      },
      byCategory: byCategory.map((c) => ({ category: c.category, total: Number(c.total) })),
    };
  },

  // ---------------------------------------------------------------- customers
  async listCustomers(q: z.infer<typeof customerListQuery>) {
    const page = toPage(q.page, q.limit);
    const where = [`EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = u.id AND r.code IN ('retail_customer','wholesale_customer'))`];
    const params: unknown[] = [];
    if (q.search) {
      const like = `%${escapeLike(q.search)}%`;
      where.push('(u.full_name LIKE ? OR u.email LIKE ? OR u.phone LIKE ? OR wp.business_name LIKE ?)');
      params.push(like, like, like, like);
    }
    if (q.type === 'wholesale') where.push('wp.user_id IS NOT NULL');
    if (q.type === 'retail') where.push('wp.user_id IS NULL');
    if (q.status) {
      where.push('u.status = ?');
      params.push(q.status);
    }
    const whereSql = `WHERE ${where.join(' AND ')}`;
    const rows = await queryRows<Record<string, any>>(
      pool,
      `SELECT u.id, u.full_name, u.email, u.phone, u.status, u.created_at, u.last_login_at,
              wp.business_name, wp.status AS wholesale_status,
              (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id) AS order_count,
              (SELECT COALESCE(SUM(o.grand_total), 0) FROM orders o WHERE o.user_id = u.id AND ${SALE}) AS total_spent,
              (SELECT MAX(o.placed_at) FROM orders o WHERE o.user_id = u.id) AS last_order_at
         FROM users u LEFT JOIN wholesale_profiles wp ON wp.user_id = u.id
         ${whereSql}
        ORDER BY u.created_at DESC LIMIT ? OFFSET ?`,
      [...params, page.limit, page.offset],
    );
    const total = await queryOne<{ n: number }>(
      pool,
      `SELECT COUNT(*) AS n FROM users u LEFT JOIN wholesale_profiles wp ON wp.user_id = u.id ${whereSql}`,
      params,
    );
    return {
      data: rows.map((c) => ({
        id: c.id, fullName: c.full_name, email: c.email, phone: c.phone, status: c.status, type: c.business_name ? 'wholesale' : 'retail',
        businessName: c.business_name, wholesaleStatus: c.wholesale_status, orderCount: c.order_count, totalSpent: Number(c.total_spent),
        lastOrderAt: c.last_order_at, lastLoginAt: c.last_login_at, createdAt: c.created_at,
      })),
      meta: pageMeta(total?.n ?? 0, page),
    };
  },

  async getCustomer(id: number) {
    const u = await queryOne<Record<string, any>>(
      pool,
      `SELECT u.*, wp.business_name, wp.business_type, wp.gst_number, wp.business_address, wp.city AS w_city, wp.state AS w_state,
              wp.pincode AS w_pincode, wp.status AS wholesale_status, wp.review_notes, wp.expected_monthly_volume_kg
         FROM users u LEFT JOIN wholesale_profiles wp ON wp.user_id = u.id WHERE u.id = ?`,
      [id],
    );
    if (!u) throw notFound('Customer not found.');
    const roles = await userRepository.roleCodes(id);
    if (!roles.some((r) => r === 'retail_customer' || r === 'wholesale_customer')) throw notFound('Customer not found.');
    const [addresses, orders, stats] = await Promise.all([
      userRepository.listAddresses(id),
      orderService.listAll({ customerId: id, page: 1, limit: 50 } as never),
      queryOne<{ orders: number; spent: number }>(
        pool,
        `SELECT COUNT(*) AS orders, COALESCE(SUM(CASE WHEN ${SALE} THEN grand_total ELSE 0 END), 0) AS spent FROM orders o WHERE o.user_id = ?`,
        [id],
      ),
    ]);
    return {
      id: u.id, fullName: u.full_name, email: u.email, phone: u.phone, status: u.status, roles, createdAt: u.created_at,
      lastLoginAt: u.last_login_at, orderCount: stats?.orders ?? 0, totalSpent: Number(stats?.spent ?? 0),
      wholesale: u.business_name
        ? {
            businessName: u.business_name, businessType: u.business_type, gstNumber: u.gst_number, businessAddress: u.business_address,
            city: u.w_city, state: u.w_state, pincode: u.w_pincode, status: u.wholesale_status, reviewNotes: u.review_notes,
            expectedMonthlyVolumeKg: u.expected_monthly_volume_kg,
          }
        : null,
      addresses: addresses.map((a) => ({
        id: a.id, label: a.label, fullName: a.full_name, phone: a.phone, line1: a.line1, line2: a.line2, landmark: a.landmark,
        city: a.city, state: a.state, pincode: a.pincode, isDefault: !!a.is_default,
      })),
      orders: orders.data,
    };
  },

  async setCustomerStatus(id: number, status: 'active' | 'suspended', req: Request) {
    const roles = await userRepository.roleCodes(id);
    if (!roles.length) throw notFound('Customer not found.');
    if (roles.some((r) => !['retail_customer', 'wholesale_customer'].includes(r))) {
      throw forbidden('Staff accounts are managed from the Staff page.');
    }
    await withTransaction(async (conn) => {
      await userRepository.setStatus(conn, id, status);
      if (status === 'suspended') {
        await sessionRepository.deleteForUser(conn, id);
        hub.closeUser(id);
      }
      await audit(req, `customer.${status === 'active' ? 'reactivated' : 'suspended'}`, 'user', id, undefined, conn);
    });
    return this.getCustomer(id);
  },

  // ---------------------------------------------------------------- wholesale
  async wholesaleApplications(q: z.infer<typeof wholesaleApplicationsQuery>) {
    const page = toPage(q.page, q.limit);
    const where = q.status ? 'WHERE wp.status = ?' : '';
    const params = q.status ? [q.status] : [];
    const rows = await queryRows<Record<string, any>>(
      pool,
      `SELECT wp.*, u.full_name, u.email, u.phone, u.status AS user_status, rv.full_name AS reviewer_name,
              (SELECT COUNT(*) FROM orders o WHERE o.user_id = u.id AND o.channel = 'wholesale') AS wholesale_orders
         FROM wholesale_profiles wp JOIN users u ON u.id = wp.user_id LEFT JOIN users rv ON rv.id = wp.reviewed_by
         ${where}
        ORDER BY FIELD(wp.status, 'pending', 'approved', 'suspended', 'rejected'), wp.created_at DESC
        LIMIT ? OFFSET ?`,
      [...params, page.limit, page.offset],
    );
    const total = await queryOne<{ n: number }>(pool, `SELECT COUNT(*) AS n FROM wholesale_profiles wp ${where}`, params);
    return {
      data: rows.map((w) => ({
        userId: w.user_id, fullName: w.full_name, email: w.email, phone: w.phone, businessName: w.business_name,
        businessType: w.business_type, gstNumber: w.gst_number, businessAddress: w.business_address, city: w.city, state: w.state,
        pincode: w.pincode, expectedMonthlyVolumeKg: w.expected_monthly_volume_kg, status: w.status, reviewNotes: w.review_notes,
        reviewedBy: w.reviewer_name, reviewedAt: w.reviewed_at, wholesaleOrders: w.wholesale_orders, appliedAt: w.created_at,
      })),
      meta: pageMeta(total?.n ?? 0, page),
    };
  },

  async reviewWholesale(userId: number, input: z.infer<typeof wholesaleReviewSchema>, req: Request) {
    await withTransaction(async (conn) => {
      const wp = await queryOne<{ status: string }>(conn, 'SELECT status FROM wholesale_profiles WHERE user_id = ? FOR UPDATE', [userId]);
      if (!wp) throw notFound('Wholesale application not found.');
      if (wp.status === input.status) throw unprocessable(`This account is already ${input.status}.`);
      if (input.status === 'rejected' && wp.status === 'approved') throw unprocessable('Suspend an approved account instead of rejecting it.');
      await execute(
        conn,
        'UPDATE wholesale_profiles SET status = ?, reviewed_by = ?, reviewed_at = NOW(), review_notes = ? WHERE user_id = ?',
        [input.status, req.auth!.userId, input.notes, userId],
      );
      // The cart switches pricing channel, so clear it to avoid mixing retail and wholesale lines.
      await execute(conn, 'DELETE ci FROM cart_items ci JOIN carts c ON c.id = ci.cart_id WHERE c.user_id = ?', [userId]);
      await audit(req, `wholesale.${input.status}`, 'user', userId, { from: wp.status, notes: input.notes }, conn);
    });
    void notify.wholesaleReviewed(userId, input.status);
    return (await this.wholesaleApplications({ page: 1, limit: 100 })).data.find((w) => w.userId === userId);
  },

  // ---------------------------------------------------------------- staff
  async roles() {
    const rows = await queryRows<{ code: string; name: string; description: string; is_staff: number; permissions: string | null }>(
      pool,
      `SELECT r.code, r.name, r.description, r.is_staff, GROUP_CONCAT(p.code ORDER BY p.code) AS permissions
         FROM roles r LEFT JOIN role_permissions rp ON rp.role_id = r.id LEFT JOIN permissions p ON p.id = rp.permission_id
        GROUP BY r.id, r.code, r.name, r.description, r.is_staff ORDER BY r.id`,
    );
    return rows.map((r) => ({ code: r.code, name: r.name, description: r.description, isStaff: !!r.is_staff, permissions: r.permissions?.split(',') ?? [] }));
  },

  async listStaff() {
    const rows = await queryRows<Record<string, any>>(
      pool,
      `SELECT u.id, u.full_name, u.email, u.phone, u.status, u.last_login_at, u.created_at,
              GROUP_CONCAT(r.code ORDER BY r.id) AS roles
         FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
        WHERE r.is_staff = 1
        GROUP BY u.id, u.full_name, u.email, u.phone, u.status, u.last_login_at, u.created_at
        ORDER BY u.full_name`,
    );
    return rows.map((s) => ({
      id: s.id, fullName: s.full_name, email: s.email, phone: s.phone, status: s.status, roles: s.roles.split(','),
      lastLoginAt: s.last_login_at, createdAt: s.created_at,
    }));
  },

  async createStaff(input: z.infer<typeof staffCreateSchema>, req: Request) {
    if (await userRepository.findByEmail(input.email)) throw conflict('An account with this email already exists.');
    const passwordHash = await hashPassword(input.password);
    const id = await withTransaction(async (conn) => {
      const userId = await userRepository.create(conn, { email: input.email, passwordHash, fullName: input.fullName, phone: input.phone });
      await userRepository.assignRoles(conn, userId, input.roles, req.auth!.userId);
      await audit(req, 'staff.created', 'user', userId, { email: input.email, roles: input.roles }, conn);
      return userId;
    });
    return (await this.listStaff()).find((s) => s.id === id);
  },

  async updateStaff(id: number, input: z.infer<typeof staffUpdateSchema>, req: Request) {
    const auth = req.auth!;
    if (id === auth.userId && (input.status === 'suspended' || (input.roles && !input.roles.includes(ROLES.SUPER_ADMIN)))) {
      throw unprocessable('You cannot suspend yourself or remove your own Super Admin role.');
    }
    const current = await userRepository.roleCodes(id);
    if (!current.length) throw notFound('Staff member not found.');
    await withTransaction(async (conn) => {
      if (input.roles) {
        // Keep any customer roles the person may also hold.
        const customerRoles = current.filter((r) => r === ROLES.RETAIL_CUSTOMER || r === ROLES.WHOLESALE_CUSTOMER);
        await userRepository.replaceRoles(conn, id, [...new Set([...input.roles, ...customerRoles])], auth.userId);
        await sessionRepository.deleteForUser(conn, id);
      }
      if (input.status) {
        await userRepository.setStatus(conn, id, input.status);
        if (input.status === 'suspended') {
          await sessionRepository.deleteForUser(conn, id);
          hub.closeUser(id);
        }
      }
      await audit(req, 'staff.updated', 'user', id, { before: current, roles: input.roles, status: input.status }, conn);
    });
    return (await this.listStaff()).find((s) => s.id === id) ?? null;
  },

  // ---------------------------------------------------------------- expenses
  async listExpenses(q: z.infer<typeof expenseListQuery>) {
    const page = toPage(q.page, q.limit);
    const where: string[] = [];
    const params: unknown[] = [];
    if (q.from) {
      where.push('e.expense_date >= ?');
      params.push(q.from);
    }
    if (q.to) {
      where.push('e.expense_date <= ?');
      params.push(q.to);
    }
    if (q.category) {
      where.push('e.category = ?');
      params.push(q.category);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await queryRows<Record<string, any>>(
      pool,
      `SELECT e.*, u.full_name AS recorded_by_name FROM expenses e LEFT JOIN users u ON u.id = e.recorded_by
         ${whereSql} ORDER BY e.expense_date DESC, e.id DESC LIMIT ? OFFSET ?`,
      [...params, page.limit, page.offset],
    );
    const total = await queryOne<{ n: number; sum: number }>(
      pool,
      `SELECT COUNT(*) AS n, COALESCE(SUM(amount), 0) AS sum FROM expenses e ${whereSql}`,
      params,
    );
    return {
      data: rows.map((e) => ({
        id: e.id, expenseDate: e.expense_date, category: e.category, amount: e.amount, description: e.description,
        reference: e.reference, recordedBy: e.recorded_by_name, createdAt: e.created_at,
      })),
      totalAmount: Number(total?.sum ?? 0),
      meta: pageMeta(total?.n ?? 0, page),
    };
  },

  async createExpense(input: z.infer<typeof expenseSchema>, req: Request) {
    const result = await execute(
      pool,
      'INSERT INTO expenses (expense_date, category, amount, description, reference, recorded_by) VALUES (?, ?, ?, ?, ?, ?)',
      [input.expenseDate, input.category, input.amount, input.description, input.reference, req.auth!.userId],
    );
    await audit(req, 'expense.created', 'expense', result.insertId, { amount: input.amount, category: input.category });
    return { id: result.insertId, ...input };
  },

  async deleteExpense(id: number, req: Request) {
    const existing = await queryOne<{ amount: number; description: string }>(pool, 'SELECT amount, description FROM expenses WHERE id = ?', [id]);
    if (!existing) throw notFound('Expense not found.');
    await execute(pool, 'DELETE FROM expenses WHERE id = ?', [id]);
    await audit(req, 'expense.deleted', 'expense', id, existing);
  },

  // ---------------------------------------------------------------- audit
  async auditLogs(q: z.infer<typeof auditListQuery>) {
    const page = toPage(q.page, q.limit, 200);
    const where: string[] = [];
    const params: unknown[] = [];
    if (q.entityType) {
      where.push('a.entity_type = ?');
      params.push(q.entityType);
    }
    if (q.action) {
      where.push('a.action LIKE ?');
      params.push(`${escapeLike(q.action)}%`);
    }
    if (q.userId) {
      where.push('a.user_id = ?');
      params.push(q.userId);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await queryRows<Record<string, any>>(
      pool,
      `SELECT a.*, u.full_name, u.email FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id
         ${whereSql} ORDER BY a.id DESC LIMIT ? OFFSET ?`,
      [...params, page.limit, page.offset],
    );
    const total = await queryOne<{ n: number }>(pool, `SELECT COUNT(*) AS n FROM audit_logs a ${whereSql}`, params);
    return {
      data: rows.map((a) => {
        let details: unknown = null;
        try {
          details = a.details ? JSON.parse(a.details) : null;
        } catch {
          details = a.details;
        }
        return {
          id: a.id, action: a.action, entityType: a.entity_type, entityId: a.entity_id, details, ipAddress: a.ip_address,
          user: a.user_id ? { id: a.user_id, fullName: a.full_name, email: a.email } : null, createdAt: a.created_at,
        };
      }),
      meta: pageMeta(total?.n ?? 0, page),
    };
  },
};
