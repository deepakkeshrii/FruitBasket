import { PERMISSIONS } from '../config/rbac.js';
import { pool, queryOne, queryRows } from '../db/pool.js';
import { hub } from './hub.js';

/**
 * Domain-level notifications. Call these AFTER the database transaction has committed.
 * They look up what they need, never throw, and carry only small non-sensitive payloads
 * (the browser re-fetches details through the normal, permission-checked API).
 */

const P = PERMISSIONS;

async function safely(label: string, fn: () => Promise<void>) {
  try {
    await fn();
  } catch (error) {
    console.error(`[realtime] ${label} failed:`, (error as Error).message);
  }
}

interface OrderBrief {
  id: number;
  order_number: string;
  user_id: number;
  status: string;
  payment_status: string;
  grand_total: number;
  channel: string;
  rider_id: number | null;
}

async function orderBrief(orderId: number) {
  return queryOne<OrderBrief>(
    pool,
    `SELECT o.id, o.order_number, o.user_id, o.status, o.payment_status, o.grand_total, o.channel,
            (SELECT da.delivery_staff_id FROM delivery_assignments da
              WHERE da.order_id = o.id AND da.status IN ('assigned','out_for_delivery') ORDER BY da.id DESC LIMIT 1) AS rider_id
       FROM orders o WHERE o.id = ?`,
    [orderId],
  );
}

export const notify = {
  /** A new order: staff see it immediately. */
  orderCreated(orderId: number) {
    return safely('orderCreated', async () => {
      const o = await orderBrief(orderId);
      if (!o) return;
      hub.publish(
        { type: 'order.created', data: { orderId: o.id, orderNumber: o.order_number, total: o.grand_total, channel: o.channel } },
        { permissions: [P.ORDERS_VIEW], userIds: [o.user_id] },
      );
    });
  },

  /** Any change to an order (status, payment, delivery, return): the customer, assigned rider and staff are told. */
  orderUpdated(orderId: number) {
    return safely('orderUpdated', async () => {
      const o = await orderBrief(orderId);
      if (!o) return;
      hub.publish(
        {
          type: 'order.updated',
          data: { orderId: o.id, orderNumber: o.order_number, status: o.status, paymentStatus: o.payment_status, total: o.grand_total },
        },
        { userIds: [o.user_id, ...(o.rider_id ? [o.rider_id] : [])], permissions: [P.ORDERS_VIEW] },
      );
    });
  },

  deliveryAssigned(orderId: number, riderId: number) {
    return safely('deliveryAssigned', async () => {
      const o = await orderBrief(orderId);
      if (!o) return;
      hub.publish({ type: 'delivery.assigned', data: { orderId: o.id, orderNumber: o.order_number } }, { userIds: [riderId] });
    });
  },

  returnRequested(orderId: number) {
    return safely('returnRequested', async () => {
      const o = await orderBrief(orderId);
      if (!o) return;
      hub.publish({ type: 'return.requested', data: { orderId: o.id, orderNumber: o.order_number } }, { permissions: [P.RETURNS_MANAGE] });
    });
  },

  /** Tell inventory staff when any of these products is at or below its low-stock threshold. */
  lowStock(productIds: number[]) {
    return safely('lowStock', async () => {
      if (!productIds.length) return;
      const rows = await queryRows<{ product_id: number; name: string; quantity_on_hand: number; low_stock_threshold: number; unit: string }>(
        pool,
        `SELECT i.product_id, p.name, i.quantity_on_hand, i.low_stock_threshold, p.unit
           FROM inventory i JOIN products p ON p.id = i.product_id
          WHERE i.product_id IN (?) AND i.quantity_on_hand <= i.low_stock_threshold`,
        [productIds],
      );
      for (const r of rows) {
        hub.publish(
          { type: 'stock.low', data: { productId: r.product_id, name: r.name, onHand: r.quantity_on_hand, unit: r.unit } },
          { permissions: [P.INVENTORY_VIEW] },
        );
      }
    });
  },

  /** After an order, check only the products it contained. */
  lowStockForOrder(orderId: number) {
    return safely('lowStockForOrder', async () => {
      const items = await queryRows<{ product_id: number }>(pool, 'SELECT DISTINCT product_id FROM order_items WHERE order_id = ? AND product_id IS NOT NULL', [orderId]);
      await notify.lowStock(items.map((i) => i.product_id));
    });
  },

  reviewCreated(reviewId: number, productName: string, pending: boolean) {
    return safely('reviewCreated', async () => {
      hub.publish({ type: 'review.created', data: { reviewId, productName, pending } }, { permissions: [P.REVIEWS_MANAGE] });
    });
  },

  /** The author learns their review was approved, rejected or answered. */
  reviewModerated(reviewId: number, authorId: number, status: string, productName: string) {
    return safely('reviewModerated', async () => {
      hub.publish({ type: 'review.moderated', data: { reviewId, status, productName } }, { userIds: [authorId], permissions: [P.REVIEWS_MANAGE] });
    });
  },

  wholesaleApplied(businessName: string) {
    return safely('wholesaleApplied', async () => {
      hub.publish({ type: 'wholesale.application', data: { businessName } }, { permissions: [P.WHOLESALE_MANAGE] });
    });
  },

  wholesaleReviewed(userId: number, status: string) {
    return safely('wholesaleReviewed', async () => {
      hub.publish({ type: 'wholesale.reviewed', data: { status } }, { userIds: [userId], permissions: [P.WHOLESALE_MANAGE] });
    });
  },
};
