import type { Request } from 'express';
import type { PoolConnection } from 'mysql2/promise';
import type { z } from 'zod';
import { BUSINESS, ORDER_TRANSITIONS, type OrderStatus } from '../config/business.js';
import { PERMISSIONS } from '../config/rbac.js';
import { execute, pool, queryOne, queryRows, withTransaction, type Queryable } from '../db/pool.js';
import { cartRepository } from '../repositories/cartRepository.js';
import { orderRepository, type OrderRow } from '../repositories/orderRepository.js';
import { productRepository } from '../repositories/productRepository.js';
import { userRepository } from '../repositories/userRepository.js';
import type { AuthContext } from '../types/auth.js';
import { notify } from '../realtime/notify.js';
import { audit } from '../utils/audit.js';
import { badRequest, conflict, notFound, unprocessable } from '../utils/errors.js';
import { generateCode, pageMeta, round2, toPage } from '../utils/helpers.js';
import type {
  CheckoutInput,
  completeDeliverySchema,
  orderListQuery,
  returnListQuery,
  returnProcessSchema,
} from '../validators/orderValidators.js';
import { channelFor } from './cartService.js';
import { inventoryService, lockInventory } from './inventoryService.js';
import { evaluateLine } from './lineRules.js';
import { orderTotals } from './pricing.js';

const canViewAll = (auth: AuthContext) => auth.permissions.has(PERMISSIONS.ORDERS_VIEW);

async function addHistory(db: Queryable, orderId: number, from: string | null, to: string, note: string | null, userId: number | null) {
  await execute(
    db,
    'INSERT INTO order_status_history (order_id, from_status, to_status, note, changed_by) VALUES (?, ?, ?, ?, ?)',
    [orderId, from, to, note, userId],
  );
}

async function setStatus(conn: PoolConnection, order: OrderRow, to: OrderStatus, note: string | null, userId: number | null) {
  const extra = to === 'delivered' ? ', delivered_at = NOW()' : '';
  await execute(conn, `UPDATE orders SET status = ? ${extra} WHERE id = ?`, [to, order.id]);
  await addHistory(conn, order.id, order.status, to, note, userId);
}

async function setPaymentStatus(
  conn: PoolConnection,
  orderId: number,
  status: 'pending' | 'collected' | 'failed' | 'refunded',
  fields: { amountCollected?: number; amountRefunded?: number; collectedBy?: number | null; notes?: string | null } = {},
) {
  const sets = ['status = ?'];
  const params: unknown[] = [status];
  if (status === 'collected') {
    sets.push('amount_collected = ?', 'collected_by = ?', 'collected_at = NOW()');
    params.push(fields.amountCollected ?? 0, fields.collectedBy ?? null);
  }
  if (status === 'refunded') {
    sets.push('amount_refunded = ?', 'refunded_at = NOW()');
    params.push(fields.amountRefunded ?? 0);
  }
  if (fields.notes !== undefined) {
    sets.push('notes = ?');
    params.push(fields.notes);
  }
  await execute(conn, `UPDATE payments SET ${sets.join(', ')} WHERE order_id = ?`, [...params, orderId]);
  await execute(conn, 'UPDATE orders SET payment_status = ? WHERE id = ?', [status, orderId]);
}

/** Cancel inside an existing transaction: restock, mark payment not collected, close deliveries. */
async function cancelInTransaction(conn: PoolConnection, order: OrderRow, reason: string, userId: number | null) {
  await execute(conn, 'UPDATE orders SET status = ?, cancelled_at = NOW(), cancel_reason = ? WHERE id = ?', [
    'cancelled',
    reason,
    order.id,
  ]);
  await addHistory(conn, order.id, order.status, 'cancelled', reason, userId);
  await inventoryService.restoreStock(conn, 'order', order.id, 'cancellation', userId, `Order ${order.order_number} cancelled`);
  if (order.payment_status === 'pending') {
    await setPaymentStatus(conn, order.id, 'failed', { notes: 'Not collected: order cancelled before delivery.' });
  }
  await execute(
    conn,
    `UPDATE delivery_assignments SET status = 'failed', completed_at = NOW(), notes = 'Order cancelled'
      WHERE order_id = ? AND status IN ('assigned','out_for_delivery')`,
    [order.id],
  );
}

function mapListRow(o: OrderRow & { item_count: number; first_image: string | null; delivery_staff?: string | null; city?: string | null }) {
  return {
    id: o.id,
    orderNumber: o.order_number,
    channel: o.channel,
    status: o.status,
    paymentMethod: o.payment_method,
    paymentStatus: o.payment_status,
    customerName: o.customer_name,
    customerPhone: o.customer_phone,
    customerEmail: o.customer_email,
    userId: o.user_id,
    grandTotal: o.grand_total,
    itemCount: o.item_count,
    image: o.first_image,
    deliveryStaff: o.delivery_staff ?? null,
    city: o.city ?? null,
    placedAt: o.placed_at,
    deliveredAt: o.delivered_at,
  };
}

export const orderService = {
  // ------------------------------------------------------------------ checkout
  /**
   * Create an order from the user's cart. Everything happens in one transaction:
   * the cart row and every inventory row are locked, prices/rules are re-validated from the
   * database, stock is deducted FIFO and the cart is cleared. The (user, Idempotency-Key)
   * unique index guarantees a retried submission returns the original order instead of a duplicate.
   */
  async placeOrder(auth: AuthContext, input: CheckoutInput, idempotencyKey: string) {
    const existing = await orderRepository.findByIdempotencyKey(auth.userId, idempotencyKey);
    if (existing) return { order: await this.getForUser(existing.id, auth), duplicate: true };

    const channel = channelFor(auth);
    let orderId: number;
    try {
      orderId = await withTransaction(async (conn) => {
        const cartId = await cartRepository.lockCart(auth.userId, conn);
        // Re-check after acquiring the lock: a concurrent identical request may have just committed.
        const dup = await orderRepository.findByIdempotencyKey(auth.userId, idempotencyKey, conn);
        if (dup) return -dup.id;

        const items = await cartRepository.items(cartId, conn);
        if (items.length === 0) throw unprocessable('Your cart is empty.');

        const productIds = items.map((i) => i.product_id);
        const [products, tiers, stock] = await Promise.all([
          productRepository.findManyByIds(productIds, conn),
          productRepository.tiers(productIds, conn),
          lockInventory(conn, productIds),
        ]);
        const byId = new Map(products.map((p) => [p.id, p]));

        const problems: { productId: number; name: string; issues: string[] }[] = [];
        let stockProblem = false;
        const lines = items.map((item) => {
          const product = byId.get(item.product_id)!;
          const ev = evaluateLine(product, tiers, item.quantity, channel, stock.get(item.product_id) ?? 0);
          if (ev.issues.length) {
            problems.push({ productId: product.id, name: product.name, issues: ev.issues });
            if (!ev.ruleViolation) stockProblem = true;
          }
          return { item, product, ev };
        });
        if (problems.length) {
          const message = `Please review your cart: ${problems.map((p) => `${p.name} — ${p.issues[0]}`).join('; ')}`;
          throw stockProblem && problems.every((p) => p.issues.every((i) => /stock/i.test(i)))
            ? conflict(message, problems)
            : unprocessable(message, problems);
        }

        const totals = orderTotals(channel, lines.reduce((s, l) => s + l.ev.lineTotal, 0));
        if (channel === 'retail' && totals.subtotal < BUSINESS.retail.minimumOrderValue) {
          throw unprocessable(`Minimum order value is ₹${BUSINESS.retail.minimumOrderValue}.`);
        }

        // Resolve the exact delivery address chosen at checkout.
        let addr: {
          fullName: string; phone: string; line1: string; line2: string | null; landmark: string | null;
          city: string; state: string; pincode: string; sourceId: number | null;
        };
        if (input.addressId) {
          const a = await userRepository.findAddress(auth.userId, input.addressId, conn);
          if (!a) throw badRequest('The selected address was not found.', [{ path: 'addressId', message: 'Choose a valid address.' }]);
          addr = { fullName: a.full_name, phone: a.phone, line1: a.line1, line2: a.line2, landmark: a.landmark, city: a.city, state: a.state, pincode: a.pincode, sourceId: a.id };
        } else {
          const a = input.address!;
          let sourceId: number | null = null;
          if (a.saveToAddressBook) {
            const count = await userRepository.countAddresses(auth.userId, conn);
            if (count < 20) {
              sourceId = await userRepository.createAddress(conn, auth.userId, {
                label: a.label ?? 'Home', fullName: a.fullName, phone: a.phone, line1: a.line1, line2: a.line2 ?? null,
                landmark: a.landmark ?? null, city: a.city, state: a.state, pincode: a.pincode, isDefault: count === 0,
              });
            }
          }
          addr = { fullName: a.fullName, phone: a.phone, line1: a.line1, line2: a.line2 ?? null, landmark: a.landmark ?? null, city: a.city, state: a.state, pincode: a.pincode, sourceId };
        }

        const orderNumber = generateCode('FB');
        const result = await execute(
          conn,
          `INSERT INTO orders (order_number, user_id, channel, status, payment_method, payment_status, customer_name, customer_email,
                               customer_phone, subtotal, delivery_fee, discount_total, grand_total, customer_notes, idempotency_key)
           VALUES (?, ?, ?, 'pending', 'cod', 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            orderNumber, auth.userId, channel, input.contact.fullName, input.contact.email, input.contact.phone,
            totals.subtotal, totals.deliveryFee, totals.discountTotal, totals.grandTotal, input.deliveryInstructions ?? null, idempotencyKey,
          ],
        );
        const newOrderId = result.insertId;

        for (const { item, product, ev } of lines) {
          await execute(
            conn,
            `INSERT INTO order_items (order_id, product_id, product_name, sku, source_type, unit, quantity, unit_price, line_total)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [newOrderId, product.id, product.name, product.sku, product.source_type, product.unit, item.quantity, ev.unitPrice, ev.lineTotal],
          );
          const balance = await inventoryService.deductStock(conn, product.id, item.quantity, stock.get(product.id) ?? 0, {
            type: 'sale',
            referenceType: 'order',
            referenceId: newOrderId,
            reason: `Order ${orderNumber}`,
            userId: auth.userId,
          });
          stock.set(product.id, balance);
        }

        await execute(
          conn,
          `INSERT INTO order_addresses (order_id, source_address_id, full_name, phone, email, line1, line2, landmark, city, state, pincode,
                                        delivery_instructions)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [newOrderId, addr.sourceId, addr.fullName, addr.phone, input.contact.email, addr.line1, addr.line2, addr.landmark, addr.city,
            addr.state, addr.pincode, input.deliveryInstructions ?? null],
        );
        await execute(conn, `INSERT INTO payments (order_id, method, amount, status) VALUES (?, 'cod', ?, 'pending')`, [newOrderId, totals.grandTotal]);
        await addHistory(conn, newOrderId, null, 'pending', 'Order placed by customer (Cash on Delivery).', auth.userId);
        await cartRepository.clear(cartId, conn);
        return newOrderId;
      });
    } catch (error) {
      // Lost a race on the idempotency unique index: return the order that won.
      if ((error as { code?: string }).code === 'ER_DUP_ENTRY') {
        const winner = await orderRepository.findByIdempotencyKey(auth.userId, idempotencyKey);
        if (winner) return { order: await this.getForUser(winner.id, auth), duplicate: true };
      }
      throw error;
    }
    if (orderId < 0) return { order: await this.getForUser(-orderId, auth), duplicate: true };
    void notify.orderCreated(orderId);
    void notify.lowStockForOrder(orderId);
    return { order: await this.getForUser(orderId, auth), duplicate: false };
  },

  // ------------------------------------------------------------------ reads
  async detail(orderId: number, includeInternal: boolean) {
    const order = await orderRepository.findById(orderId);
    if (!order) throw notFound('Order not found.');
    const [items, address, history, payment, assignment, returns] = await Promise.all([
      orderRepository.items(orderId),
      orderRepository.address(orderId),
      orderRepository.history(orderId),
      orderRepository.payment(orderId),
      orderRepository.activeAssignment(orderId),
      orderRepository.returns(orderId),
    ]);
    const deliveredAt = order.delivered_at ? order.delivered_at.getTime() : null;
    const withinReturnWindow = deliveredAt !== null && Date.now() - deliveredAt <= BUSINESS.returnWindowDays * 86400_000;
    const openReturn = returns.some((r) => r.status === 'requested' || r.status === 'approved');
    return {
      id: order.id,
      orderNumber: order.order_number,
      userId: order.user_id,
      channel: order.channel,
      status: order.status,
      paymentMethod: order.payment_method,
      paymentStatus: order.payment_status,
      customer: { name: order.customer_name, email: order.customer_email, phone: order.customer_phone },
      items: items.map((i) => ({
        id: i.id, productId: i.product_id, name: i.product_name, slug: i.slug, sku: i.sku, sourceType: i.source_type,
        unit: i.unit, quantity: i.quantity, unitPrice: i.unit_price, lineTotal: i.line_total, image: i.image,
      })),
      deliveryAddress: address && {
        fullName: address.full_name, phone: address.phone, email: address.email, line1: address.line1, line2: address.line2,
        landmark: address.landmark, city: address.city, state: address.state, pincode: address.pincode,
        deliveryInstructions: address.delivery_instructions,
      },
      totals: {
        subtotal: order.subtotal, deliveryFee: order.delivery_fee, discountTotal: order.discount_total, grandTotal: order.grand_total,
      },
      cancelReason: order.cancel_reason,
      placedAt: order.placed_at,
      deliveredAt: order.delivered_at,
      cancelledAt: order.cancelled_at,
      statusHistory: history.map((h) => ({
        id: h.id, fromStatus: h.from_status, toStatus: h.to_status, note: h.note,
        changedBy: includeInternal ? h.changed_by_name : undefined, createdAt: h.created_at,
      })),
      payment: payment && {
        method: payment.method, provider: payment.provider, amount: payment.amount, amountCollected: payment.amount_collected,
        amountRefunded: payment.amount_refunded, status: payment.status, collectedAt: payment.collected_at,
        refundedAt: payment.refunded_at, collectedBy: includeInternal ? payment.collected_by_name : undefined,
        notes: includeInternal ? payment.notes : undefined,
      },
      delivery: assignment && {
        assignmentId: assignment.id, staffId: includeInternal ? assignment.delivery_staff_id : undefined,
        staffName: assignment.staff_name, staffPhone: assignment.staff_phone, status: assignment.status,
        assignedAt: assignment.assigned_at, startedAt: assignment.started_at, completedAt: assignment.completed_at,
        notes: includeInternal ? assignment.notes : undefined,
      },
      returns: returns.map((r) => ({
        id: r.id, reason: r.reason, status: r.status, refundAmount: r.refund_amount, restocked: !!r.restocked,
        resolutionNote: r.resolution_note, createdAt: r.created_at, processedAt: r.processed_at,
      })),
      canCancel: (BUSINESS.customerCancellableStatuses as readonly string[]).includes(order.status),
      canRequestReturn: order.status === 'delivered' && withinReturnWindow && !openReturn,
      allowedTransitions: includeInternal ? ORDER_TRANSITIONS[order.status as OrderStatus] ?? [] : undefined,
    };
  },

  /** Customers see only their own orders; staff with orders.view see any order. */
  async getForUser(orderId: number, auth: AuthContext) {
    const order = await orderRepository.findById(orderId);
    if (!order) throw notFound('Order not found.');
    const staff = canViewAll(auth);
    if (order.user_id !== auth.userId && !staff) throw notFound('Order not found.');
    return this.detail(orderId, staff);
  },

  async listMine(auth: AuthContext, q: z.infer<typeof orderListQuery>) {
    const page = toPage(q.page, q.limit, 50);
    const { rows, total } = await orderRepository.list({ userId: auth.userId, status: q.status }, page.limit, page.offset);
    return { data: rows.map(mapListRow), meta: pageMeta(total, page) };
  },

  async listAll(q: z.infer<typeof orderListQuery>) {
    const page = toPage(q.page, q.limit);
    const { rows, total } = await orderRepository.list({ ...q, userId: q.customerId }, page.limit, page.offset);
    return { data: rows.map(mapListRow), meta: pageMeta(total, page) };
  },

  // ------------------------------------------------------------------ lifecycle
  async updateStatus(orderId: number, to: OrderStatus, note: string | null, req: Request) {
    const auth = req.auth!;
    await withTransaction(async (conn) => {
      const order = await orderRepository.findById(orderId, conn, true);
      if (!order) throw notFound('Order not found.');
      const allowed = ORDER_TRANSITIONS[order.status as OrderStatus] ?? [];
      if (!allowed.includes(to)) {
        throw unprocessable(`Cannot change an order from "${order.status}" to "${to}".`, { allowed });
      }
      if (to === 'cancelled') {
        await cancelInTransaction(conn, order, note ?? 'Cancelled by staff', auth.userId);
      } else {
        if (to === 'out_for_delivery') {
          const assignment = await orderRepository.activeAssignment(orderId, conn);
          if (!assignment || !['assigned', 'out_for_delivery'].includes(assignment.status)) {
            throw unprocessable('Assign a delivery person before dispatching this order.');
          }
          await execute(conn, `UPDATE delivery_assignments SET status = 'out_for_delivery', started_at = COALESCE(started_at, NOW()) WHERE id = ?`, [assignment.id]);
        }
        if (to === 'delivered') {
          await execute(
            conn,
            `UPDATE delivery_assignments SET status = 'delivered', completed_at = NOW()
              WHERE order_id = ? AND status IN ('assigned','out_for_delivery')`,
            [orderId],
          );
        }
        if (to === 'packed' && order.status === 'out_for_delivery') {
          await execute(
            conn,
            `UPDATE delivery_assignments SET status = 'failed', completed_at = NOW() WHERE order_id = ? AND status = 'out_for_delivery'`,
            [orderId],
          );
        }
        await setStatus(conn, order, to, note, auth.userId);
      }
      await audit(req, 'order.status_changed', 'order', orderId, { from: order.status, to, note }, conn);
    });
    void notify.orderUpdated(orderId);
    return this.detail(orderId, true);
  },

  /** Customer cancellation (pending/confirmed only) or staff cancellation (before dispatch). */
  async cancel(orderId: number, reason: string, req: Request) {
    const auth = req.auth!;
    await withTransaction(async (conn) => {
      const order = await orderRepository.findById(orderId, conn, true);
      const isStaff = auth.permissions.has(PERMISSIONS.ORDERS_MANAGE);
      if (!order || (order.user_id !== auth.userId && !isStaff)) throw notFound('Order not found.');
      const ownerCancelling = order.user_id === auth.userId && !isStaff;
      const allowed = ownerCancelling
        ? (BUSINESS.customerCancellableStatuses as readonly string[]).includes(order.status)
        : (ORDER_TRANSITIONS[order.status as OrderStatus] ?? []).includes('cancelled');
      if (!allowed) {
        throw unprocessable(
          ownerCancelling
            ? 'This order is already being prepared and can no longer be cancelled online. Please contact support.'
            : `An order in "${order.status}" status cannot be cancelled.`,
        );
      }
      await cancelInTransaction(conn, order, ownerCancelling ? `Cancelled by customer: ${reason}` : reason, auth.userId);
      if (!ownerCancelling) await audit(req, 'order.cancelled', 'order', orderId, { reason }, conn);
    });
    void notify.orderUpdated(orderId);
    return this.getForUser(orderId, auth);
  },

  // ------------------------------------------------------------------ delivery
  async deliveryStaff() {
    const rows = await queryRows<{ id: number; full_name: string; phone: string | null; active_assignments: number }>(
      pool,
      `SELECT u.id, u.full_name, u.phone,
              (SELECT COUNT(*) FROM delivery_assignments da WHERE da.delivery_staff_id = u.id AND da.status IN ('assigned','out_for_delivery')) AS active_assignments
         FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
        WHERE r.code = 'delivery_staff' AND u.status = 'active'
        ORDER BY active_assignments, u.full_name`,
    );
    return rows.map((r) => ({ id: r.id, fullName: r.full_name, phone: r.phone, activeAssignments: r.active_assignments }));
  },

  async assignDelivery(orderId: number, staffId: number, notes: string | null, req: Request) {
    const auth = req.auth!;
    await withTransaction(async (conn) => {
      const order = await orderRepository.findById(orderId, conn, true);
      if (!order) throw notFound('Order not found.');
      if (!['confirmed', 'processing', 'packed'].includes(order.status)) {
        throw unprocessable('Only confirmed, processing or packed orders can be assigned for delivery.');
      }
      const staff = await queryOne<{ full_name: string }>(
        conn,
        `SELECT u.full_name FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
          WHERE u.id = ? AND r.code = 'delivery_staff' AND u.status = 'active'`,
        [staffId],
      );
      if (!staff) throw badRequest('Choose an active delivery staff member.');
      await execute(
        conn,
        `UPDATE delivery_assignments SET status = 'reassigned', completed_at = NOW()
          WHERE order_id = ? AND status IN ('assigned','out_for_delivery')`,
        [orderId],
      );
      await execute(conn, 'INSERT INTO delivery_assignments (order_id, delivery_staff_id, assigned_by, notes) VALUES (?, ?, ?, ?)', [
        orderId, staffId, auth.userId, notes,
      ]);
      await addHistory(conn, orderId, order.status, order.status, `Delivery assigned to ${staff.full_name}`, auth.userId);
      await audit(req, 'order.delivery_assigned', 'order', orderId, { deliveryStaffId: staffId }, conn);
    });
    void notify.orderUpdated(orderId);
    void notify.deliveryAssigned(orderId, staffId);
    return this.detail(orderId, true);
  },

  async myAssignments(auth: AuthContext, status: 'active' | 'completed' | 'all') {
    const filter =
      status === 'active'
        ? "AND da.status IN ('assigned','out_for_delivery')"
        : status === 'completed'
          ? "AND da.status IN ('delivered','failed')"
          : "AND da.status <> 'reassigned'";
    const rows = await queryRows<Record<string, any>>(
      pool,
      `SELECT da.id AS assignment_id, da.status AS assignment_status, da.assigned_at, da.started_at, da.completed_at, da.notes,
              o.id AS order_id, o.order_number, o.status AS order_status, o.grand_total, o.payment_status, o.channel,
              oa.full_name, oa.phone, oa.line1, oa.line2, oa.landmark, oa.city, oa.state, oa.pincode, oa.delivery_instructions,
              (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS item_count,
              (SELECT GROUP_CONCAT(CONCAT(oi.product_name, ' × ', TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM oi.quantity)), ' ', oi.unit) SEPARATOR ', ')
                 FROM order_items oi WHERE oi.order_id = o.id) AS items_summary
         FROM delivery_assignments da
         JOIN orders o ON o.id = da.order_id
         JOIN order_addresses oa ON oa.order_id = o.id
        WHERE da.delivery_staff_id = ? ${filter}
        ORDER BY FIELD(da.status, 'out_for_delivery', 'assigned', 'delivered', 'failed'), da.assigned_at DESC
        LIMIT 100`,
      [auth.userId],
    );
    return rows.map((r) => ({
      assignmentId: r.assignment_id,
      assignmentStatus: r.assignment_status,
      assignedAt: r.assigned_at,
      startedAt: r.started_at,
      completedAt: r.completed_at,
      notes: r.notes,
      order: {
        id: r.order_id, orderNumber: r.order_number, status: r.order_status, grandTotal: r.grand_total,
        paymentStatus: r.payment_status, channel: r.channel, itemCount: r.item_count, itemsSummary: r.items_summary,
      },
      address: {
        fullName: r.full_name, phone: r.phone, line1: r.line1, line2: r.line2, landmark: r.landmark, city: r.city,
        state: r.state, pincode: r.pincode, deliveryInstructions: r.delivery_instructions,
      },
    }));
  },

  async startDelivery(assignmentId: number, req: Request) {
    const auth = req.auth!;
    let orderId = 0;
    await withTransaction(async (conn) => {
      const a = await queryOne<{ id: number; order_id: number; delivery_staff_id: number; status: string }>(
        conn,
        'SELECT * FROM delivery_assignments WHERE id = ? FOR UPDATE',
        [assignmentId],
      );
      if (!a || a.delivery_staff_id !== auth.userId) throw notFound('Delivery assignment not found.');
      orderId = a.order_id;
      if (a.status !== 'assigned') throw unprocessable('This delivery has already been started or closed.');
      const order = (await orderRepository.findById(a.order_id, conn, true))!;
      if (!['confirmed', 'processing', 'packed'].includes(order.status)) {
        throw unprocessable(`Order is "${order.status}" and cannot be dispatched.`);
      }
      await execute(conn, `UPDATE delivery_assignments SET status = 'out_for_delivery', started_at = NOW() WHERE id = ?`, [assignmentId]);
      await setStatus(conn, order, 'out_for_delivery', 'Picked up by delivery staff', auth.userId);
    });
    void notify.orderUpdated(orderId);
    return { ok: true };
  },

  /** Delivery staff closes a delivery and records whether COD cash was collected. */
  async completeDelivery(assignmentId: number, input: z.infer<typeof completeDeliverySchema>, req: Request) {
    const auth = req.auth!;
    let orderId = 0;
    await withTransaction(async (conn) => {
      const a = await queryOne<{ id: number; order_id: number; delivery_staff_id: number; status: string }>(
        conn,
        'SELECT * FROM delivery_assignments WHERE id = ? FOR UPDATE',
        [assignmentId],
      );
      if (!a || a.delivery_staff_id !== auth.userId) throw notFound('Delivery assignment not found.');
      orderId = a.order_id;
      if (a.status !== 'out_for_delivery') throw unprocessable('Start the delivery before marking it complete.');
      const order = (await orderRepository.findById(a.order_id, conn, true))!;
      if (order.status !== 'out_for_delivery') throw unprocessable(`Order is "${order.status}", not out for delivery.`);

      if (!input.delivered) {
        await execute(conn, `UPDATE delivery_assignments SET status = 'failed', completed_at = NOW(), notes = ? WHERE id = ?`, [
          input.notes ?? 'Delivery attempt failed', assignmentId,
        ]);
        await setStatus(conn, order, 'packed', `Delivery attempt failed: ${input.notes ?? 'no reason given'}`, auth.userId);
        return;
      }

      if (input.cashCollected) {
        const amount = input.amountCollected ?? order.grand_total;
        if (Math.abs(amount - order.grand_total) > 0.009) {
          throw unprocessable(`Collected amount must equal the order total of ₹${order.grand_total.toFixed(2)}.`);
        }
      }
      await execute(conn, `UPDATE delivery_assignments SET status = 'delivered', completed_at = NOW(), notes = ? WHERE id = ?`, [
        input.notes, assignmentId,
      ]);
      await setStatus(conn, order, 'delivered', 'Delivered to customer', auth.userId);
      if (input.cashCollected) {
        await setPaymentStatus(conn, order.id, 'collected', {
          amountCollected: order.grand_total, collectedBy: auth.userId, notes: input.notes ?? 'COD collected at delivery',
        });
      } else {
        await setPaymentStatus(conn, order.id, 'failed', { notes: input.notes ?? 'Cash not collected at delivery' });
      }
      await audit(req, 'delivery.completed', 'order', order.id, { cashCollected: input.cashCollected, amount: order.grand_total }, conn);
    });
    void notify.orderUpdated(orderId);
    return { ok: true };
  },

  /** Accountant reconciliation of a payment (e.g. cash received later at the shop). */
  async updatePayment(orderId: number, status: 'collected' | 'failed' | 'refunded', notes: string | null, amount: number | undefined, req: Request) {
    await withTransaction(async (conn) => {
      const order = await orderRepository.findById(orderId, conn, true);
      if (!order) throw notFound('Order not found.');
      const payment = (await orderRepository.payment(orderId, conn))!;
      if (status === 'collected') {
        if (order.status !== 'delivered') throw unprocessable('Cash can only be marked collected for delivered orders.');
        if (payment.status === 'collected' || payment.status === 'refunded') throw unprocessable('Payment is already settled.');
        await setPaymentStatus(conn, orderId, 'collected', { amountCollected: order.grand_total, collectedBy: req.auth!.userId, notes });
      } else if (status === 'refunded') {
        if (payment.status !== 'collected') throw unprocessable('Only collected payments can be refunded.');
        const refund = amount ?? payment.amount_collected;
        if (refund <= 0 || refund - payment.amount_collected > 0.009) throw unprocessable('Refund must be between ₹0 and the collected amount.');
        await setPaymentStatus(conn, orderId, 'refunded', { amountRefunded: refund, notes });
      } else {
        if (payment.status !== 'pending') throw unprocessable('Only pending payments can be marked not collected.');
        await setPaymentStatus(conn, orderId, 'failed', { notes });
      }
      await audit(req, 'payment.updated', 'order', orderId, { from: payment.status, to: status, amount, notes }, conn);
    });
    void notify.orderUpdated(orderId);
    return this.detail(orderId, true);
  },

  // ------------------------------------------------------------------ returns
  async requestReturn(orderId: number, reason: string, req: Request) {
    const auth = req.auth!;
    const isStaff = auth.permissions.has(PERMISSIONS.RETURNS_MANAGE);
    await withTransaction(async (conn) => {
      const order = await orderRepository.findById(orderId, conn, true);
      if (!order || (order.user_id !== auth.userId && !isStaff)) throw notFound('Order not found.');
      if (order.status !== 'delivered') throw unprocessable('Only delivered orders can be returned.');
      if (!isStaff && order.delivered_at && Date.now() - order.delivered_at.getTime() > BUSINESS.returnWindowDays * 86400_000) {
        throw unprocessable(`Returns must be requested within ${BUSINESS.returnWindowDays} days of delivery.`);
      }
      const open = await queryOne(conn, `SELECT id FROM returns WHERE order_id = ? AND status IN ('requested','approved')`, [orderId]);
      if (open) throw conflict('A return request is already open for this order.');
      await execute(conn, 'INSERT INTO returns (order_id, requested_by, reason) VALUES (?, ?, ?)', [orderId, auth.userId, reason]);
      await addHistory(conn, orderId, order.status, order.status, `Return requested: ${reason}`, auth.userId);
    });
    void notify.returnRequested(orderId);
    void notify.orderUpdated(orderId);
    return this.getForUser(orderId, auth);
  },

  async listReturns(q: z.infer<typeof returnListQuery>) {
    const page = toPage(q.page, q.limit);
    const where = q.status ? 'WHERE r.status = ?' : '';
    const params = q.status ? [q.status] : [];
    const rows = await queryRows<Record<string, any>>(
      pool,
      `SELECT r.*, o.order_number, o.customer_name, o.customer_phone, o.grand_total, o.payment_status, o.delivered_at
         FROM returns r JOIN orders o ON o.id = r.order_id ${where}
        ORDER BY FIELD(r.status, 'requested', 'approved', 'completed', 'rejected'), r.created_at DESC
        LIMIT ? OFFSET ?`,
      [...params, page.limit, page.offset],
    );
    const total = await queryOne<{ n: number }>(pool, `SELECT COUNT(*) AS n FROM returns r ${where}`, params);
    return {
      data: rows.map((r) => ({
        id: r.id, orderId: r.order_id, orderNumber: r.order_number, customerName: r.customer_name, customerPhone: r.customer_phone,
        grandTotal: r.grand_total, paymentStatus: r.payment_status, reason: r.reason, status: r.status, refundAmount: r.refund_amount,
        restocked: !!r.restocked, resolutionNote: r.resolution_note, createdAt: r.created_at, processedAt: r.processed_at,
        deliveredAt: r.delivered_at,
      })),
      meta: pageMeta(total?.n ?? 0, page),
    };
  },

  async processReturn(returnId: number, input: z.infer<typeof returnProcessSchema>, req: Request) {
    const auth = req.auth!;
    const allowed: Record<string, string[]> = { requested: ['approved', 'rejected', 'completed'], approved: ['completed', 'rejected'] };
    let orderId = 0;
    await withTransaction(async (conn) => {
      const ret = await queryOne<{ id: number; order_id: number; status: string }>(conn, 'SELECT * FROM returns WHERE id = ? FOR UPDATE', [returnId]);
      if (!ret) throw notFound('Return not found.');
      if (!(allowed[ret.status] ?? []).includes(input.status)) {
        throw unprocessable(`A "${ret.status}" return cannot be marked "${input.status}".`);
      }
      orderId = ret.order_id;
      const order = (await orderRepository.findById(ret.order_id, conn, true))!;
      let refund = 0;
      if (input.status === 'completed') {
        const payment = (await orderRepository.payment(order.id, conn))!;
        if (payment.status === 'collected') {
          refund = input.refundAmount ?? payment.amount_collected;
          if (refund - payment.amount_collected > 0.009) throw unprocessable('Refund cannot exceed the amount collected.');
          if (refund > 0) await setPaymentStatus(conn, order.id, 'refunded', { amountRefunded: refund, notes: `Refund for return #${ret.id}` });
        } else if ((input.refundAmount ?? 0) > 0) {
          throw unprocessable('No payment was collected for this order, so there is nothing to refund.');
        }
        if (input.restock) {
          await inventoryService.restoreStock(conn, 'order', order.id, 'return', auth.userId, `Return #${ret.id} for ${order.order_number}`);
        }
        if (order.status === 'delivered') {
          await setStatus(conn, order, 'returned', input.resolutionNote ?? 'Return completed', auth.userId);
        }
      }
      await execute(
        conn,
        `UPDATE returns SET status = ?, refund_amount = ?, restocked = ?, processed_by = ?, processed_at = NOW(), resolution_note = ? WHERE id = ?`,
        [input.status, round2(refund), input.status === 'completed' && input.restock ? 1 : 0, auth.userId, input.resolutionNote, returnId],
      );
      await audit(req, `return.${input.status}`, 'return', returnId, { orderId: order.id, refund, restock: input.restock }, conn);
    });
    void notify.orderUpdated(orderId);
    return { ok: true };
  },
};


