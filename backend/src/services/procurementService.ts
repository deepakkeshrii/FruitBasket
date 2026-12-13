import type { Request } from 'express';
import type { z } from 'zod';
import { execute, pool, queryOne, queryRows, withTransaction } from '../db/pool.js';
import { audit } from '../utils/audit.js';
import { badRequest, conflict, notFound, unprocessable } from '../utils/errors.js';
import { escapeLike, generateCode, pageMeta, round2, toPage } from '../utils/helpers.js';
import type {
  harvestSchema,
  procurementListQuery,
  procurementOrderSchema,
  supplierPaymentSchema,
  supplierSchema,
} from '../validators/operationsValidators.js';
import type { pagination } from '../validators/common.js';
import { inventoryService } from './inventoryService.js';

type SupplierInput = z.infer<typeof supplierSchema>;

const mapSupplier = (s: Record<string, any>) => ({
  id: s.id,
  name: s.name,
  contactPerson: s.contact_person,
  phone: s.phone,
  email: s.email,
  gstNumber: s.gst_number,
  address: s.address,
  city: s.city,
  state: s.state,
  fruitsSupplied: s.fruits_supplied,
  paymentTerms: s.payment_terms,
  isActive: !!s.is_active,
  totalPurchased: Number(s.total_purchased ?? 0),
  totalPaid: Number(s.total_paid ?? 0),
  outstanding: round2(Number(s.total_purchased ?? 0) - Number(s.total_paid ?? 0)),
  orderCount: Number(s.order_count ?? 0),
  createdAt: s.created_at,
});

export const procurementService = {
  // ---------------------------------------------------------------- suppliers
  async listSuppliers(search?: string, activeOnly = false) {
    const where: string[] = [];
    const params: unknown[] = [];
    if (search) {
      const like = `%${escapeLike(search)}%`;
      where.push('(s.name LIKE ? OR s.contact_person LIKE ? OR s.fruits_supplied LIKE ? OR s.city LIKE ?)');
      params.push(like, like, like, like);
    }
    if (activeOnly) where.push('s.is_active = 1');
    const rows = await queryRows<Record<string, any>>(
      pool,
      `SELECT s.*,
              (SELECT COALESCE(SUM(po.total_cost), 0) FROM procurement_orders po WHERE po.supplier_id = s.id AND po.status <> 'cancelled') AS total_purchased,
              (SELECT COALESCE(SUM(po.amount_paid), 0) FROM procurement_orders po WHERE po.supplier_id = s.id) AS total_paid,
              (SELECT COUNT(*) FROM procurement_orders po WHERE po.supplier_id = s.id) AS order_count
         FROM suppliers s ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY s.is_active DESC, s.name`,
      params,
    );
    return rows.map(mapSupplier);
  },

  async getSupplier(id: number) {
    const rows = await queryRows<Record<string, any>>(
      pool,
      `SELECT s.*,
              (SELECT COALESCE(SUM(po.total_cost), 0) FROM procurement_orders po WHERE po.supplier_id = s.id AND po.status <> 'cancelled') AS total_purchased,
              (SELECT COALESCE(SUM(po.amount_paid), 0) FROM procurement_orders po WHERE po.supplier_id = s.id) AS total_paid,
              (SELECT COUNT(*) FROM procurement_orders po WHERE po.supplier_id = s.id) AS order_count
         FROM suppliers s WHERE s.id = ?`,
      [id],
    );
    if (!rows[0]) throw notFound('Supplier not found.');
    const orders = await this.listOrders({ supplierId: id, page: 1, limit: 50 });
    const payments = await queryRows<Record<string, any>>(
      pool,
      `SELECT sp.*, po.po_number FROM supplier_payments sp JOIN procurement_orders po ON po.id = sp.procurement_order_id
        WHERE sp.supplier_id = ? ORDER BY sp.paid_on DESC, sp.id DESC LIMIT 50`,
      [id],
    );
    return {
      ...mapSupplier(rows[0]),
      orders: orders.data,
      payments: payments.map((p) => ({
        id: p.id, poNumber: p.po_number, amount: p.amount, paidOn: p.paid_on, method: p.method, reference: p.reference, notes: p.notes,
      })),
    };
  },

  async createSupplier(input: SupplierInput, req: Request) {
    const result = await execute(
      pool,
      `INSERT INTO suppliers (name, contact_person, phone, email, gst_number, address, city, state, fruits_supplied, payment_terms, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [input.name, input.contactPerson, input.phone ?? null, input.email ?? null, input.gstNumber ?? null, input.address, input.city,
        input.state, input.fruitsSupplied, input.paymentTerms, input.isActive ? 1 : 0],
    );
    await audit(req, 'supplier.created', 'supplier', result.insertId, { name: input.name });
    return this.getSupplier(result.insertId);
  },

  async updateSupplier(id: number, input: SupplierInput, req: Request) {
    const result = await execute(
      pool,
      `UPDATE suppliers SET name = ?, contact_person = ?, phone = ?, email = ?, gst_number = ?, address = ?, city = ?, state = ?,
              fruits_supplied = ?, payment_terms = ?, is_active = ? WHERE id = ?`,
      [input.name, input.contactPerson, input.phone ?? null, input.email ?? null, input.gstNumber ?? null, input.address, input.city,
        input.state, input.fruitsSupplied, input.paymentTerms, input.isActive ? 1 : 0, id],
    );
    if (result.affectedRows === 0) throw notFound('Supplier not found.');
    await audit(req, 'supplier.updated', 'supplier', id, { name: input.name, isActive: input.isActive });
    return this.getSupplier(id);
  },

  // ---------------------------------------------------------------- purchase orders
  async listOrders(q: Partial<z.infer<typeof procurementListQuery>> & z.infer<typeof pagination>) {
    const page = toPage(q.page, q.limit);
    const where: string[] = [];
    const params: unknown[] = [];
    if (q.supplierId) {
      where.push('po.supplier_id = ?');
      params.push(q.supplierId);
    }
    if (q.status) {
      where.push('po.status = ?');
      params.push(q.status);
    }
    if (q.paymentStatus) {
      where.push('po.payment_status = ?');
      params.push(q.paymentStatus);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await queryRows<Record<string, any>>(
      pool,
      `SELECT po.*, s.name AS supplier_name,
              (SELECT COUNT(*) FROM procurement_items pi WHERE pi.procurement_order_id = po.id) AS item_count,
              (SELECT GROUP_CONCAT(p.name ORDER BY pi.id SEPARATOR ', ') FROM procurement_items pi JOIN products p ON p.id = pi.product_id
                WHERE pi.procurement_order_id = po.id) AS items_summary
         FROM procurement_orders po JOIN suppliers s ON s.id = po.supplier_id
         ${whereSql}
        ORDER BY po.order_date DESC, po.id DESC LIMIT ? OFFSET ?`,
      [...params, page.limit, page.offset],
    );
    const total = await queryOne<{ n: number }>(pool, `SELECT COUNT(*) AS n FROM procurement_orders po ${whereSql}`, params);
    return {
      data: rows.map((o) => ({
        id: o.id, poNumber: o.po_number, supplierId: o.supplier_id, supplierName: o.supplier_name, orderDate: o.order_date,
        expectedDate: o.expected_date, receivedAt: o.received_at, status: o.status, totalCost: o.total_cost, amountPaid: o.amount_paid,
        balanceDue: round2(o.status === 'cancelled' ? 0 : o.total_cost - o.amount_paid), paymentStatus: o.payment_status,
        itemCount: o.item_count, itemsSummary: o.items_summary, notes: o.notes, createdAt: o.created_at,
      })),
      meta: pageMeta(total?.n ?? 0, page),
    };
  },

  async getOrder(id: number) {
    const o = await queryOne<Record<string, any>>(
      pool,
      `SELECT po.*, s.name AS supplier_name, s.phone AS supplier_phone, u.full_name AS created_by_name
         FROM procurement_orders po JOIN suppliers s ON s.id = po.supplier_id LEFT JOIN users u ON u.id = po.created_by
        WHERE po.id = ?`,
      [id],
    );
    if (!o) throw notFound('Purchase order not found.');
    const [items, payments] = await Promise.all([
      queryRows<Record<string, any>>(
        pool,
        `SELECT pi.*, p.name AS product_name, p.unit, b.batch_code, b.quantity_remaining
           FROM procurement_items pi JOIN products p ON p.id = pi.product_id
           LEFT JOIN product_batches b ON b.procurement_item_id = pi.id
          WHERE pi.procurement_order_id = ? ORDER BY pi.id`,
        [id],
      ),
      queryRows<Record<string, any>>(
        pool,
        `SELECT sp.*, u.full_name AS recorded_by_name FROM supplier_payments sp LEFT JOIN users u ON u.id = sp.recorded_by
          WHERE sp.procurement_order_id = ? ORDER BY sp.paid_on, sp.id`,
        [id],
      ),
    ]);
    return {
      id: o.id, poNumber: o.po_number, supplierId: o.supplier_id, supplierName: o.supplier_name, supplierPhone: o.supplier_phone,
      orderDate: o.order_date, expectedDate: o.expected_date, receivedAt: o.received_at, status: o.status, totalCost: o.total_cost,
      amountPaid: o.amount_paid, balanceDue: round2(o.status === 'cancelled' ? 0 : o.total_cost - o.amount_paid),
      paymentStatus: o.payment_status, notes: o.notes, createdBy: o.created_by_name, createdAt: o.created_at,
      items: items.map((i) => ({
        id: i.id, productId: i.product_id, productName: i.product_name, unit: i.unit, quantity: i.quantity, unitCost: i.unit_cost,
        lineTotal: i.line_total, grade: i.grade, qualityNotes: i.quality_notes, expiryDate: i.expiry_date, batchCode: i.batch_code,
        batchRemaining: i.quantity_remaining,
      })),
      payments: payments.map((p) => ({
        id: p.id, amount: p.amount, paidOn: p.paid_on, method: p.method, reference: p.reference, notes: p.notes, recordedBy: p.recorded_by_name,
      })),
    };
  },

  /** Externally procured fruits only: orchard produce enters stock through harvest records. */
  async createOrder(input: z.infer<typeof procurementOrderSchema>, req: Request) {
    const supplier = await queryOne<{ is_active: number }>(pool, 'SELECT is_active FROM suppliers WHERE id = ?', [input.supplierId]);
    if (!supplier) throw badRequest('Supplier not found.');
    if (!supplier.is_active) throw unprocessable('This supplier is inactive.');
    const productIds = [...new Set(input.items.map((i) => i.productId))];
    if (productIds.length !== input.items.length) throw badRequest('Each product can appear only once per purchase order.');
    const products = await queryRows<{ id: number; name: string; source_type: string }>(
      pool,
      'SELECT id, name, source_type FROM products WHERE id IN (?)',
      [productIds],
    );
    if (products.length !== productIds.length) throw badRequest('One or more products do not exist.');
    const orchard = products.filter((p) => p.source_type === 'orchard');
    if (orchard.length) {
      throw unprocessable(`${orchard.map((p) => p.name).join(', ')} are own-orchard products. Record them as orchard harvests instead.`);
    }

    const total = round2(input.items.reduce((s, i) => s + i.quantity * i.unitCost, 0));
    const id = await withTransaction(async (conn) => {
      const result = await execute(
        conn,
        `INSERT INTO procurement_orders (po_number, supplier_id, order_date, expected_date, total_cost, notes, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [generateCode('PO'), input.supplierId, input.orderDate, input.expectedDate ?? null, total, input.notes, req.auth!.userId],
      );
      for (const item of input.items) {
        await execute(
          conn,
          `INSERT INTO procurement_items (procurement_order_id, product_id, quantity, unit_cost, line_total, grade, quality_notes, expiry_date)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [result.insertId, item.productId, item.quantity, item.unitCost, round2(item.quantity * item.unitCost), item.grade,
            item.qualityNotes, item.expiryDate ?? null],
        );
      }
      await audit(req, 'procurement.created', 'procurement_order', result.insertId, { supplierId: input.supplierId, total }, conn);
      return result.insertId;
    });
    return this.getOrder(id);
  },

  /** Receiving a purchase order creates one stock batch per line and increases inventory. */
  async receiveOrder(id: number, req: Request) {
    await withTransaction(async (conn) => {
      const po = await queryOne<{ id: number; status: string; po_number: string }>(
        conn,
        'SELECT id, status, po_number FROM procurement_orders WHERE id = ? FOR UPDATE',
        [id],
      );
      if (!po) throw notFound('Purchase order not found.');
      if (po.status !== 'ordered') throw unprocessable(`This purchase order is already ${po.status}.`);
      const items = await queryRows<{ id: number; product_id: number; quantity: number; unit_cost: number; grade: string | null;
        quality_notes: string | null; expiry_date: string | null }>(conn, 'SELECT * FROM procurement_items WHERE procurement_order_id = ?', [id]);
      for (const item of items) {
        await inventoryService.receiveStock(
          conn,
          {
            productId: item.product_id, quantity: item.quantity, batchSource: 'procurement', procurementItemId: item.id,
            unitCost: item.unit_cost, grade: item.grade, qualityNotes: item.quality_notes,
            expiryDate: item.expiry_date ?? null,
          },
          { type: 'procurement', referenceType: 'procurement_order', referenceId: id, reason: `Received ${po.po_number}`, userId: req.auth!.userId },
        );
      }
      await execute(conn, `UPDATE procurement_orders SET status = 'received', received_at = NOW() WHERE id = ?`, [id]);
      await audit(req, 'procurement.received', 'procurement_order', id, { items: items.length }, conn);
    });
    return this.getOrder(id);
  },

  async cancelOrder(id: number, req: Request) {
    await withTransaction(async (conn) => {
      const po = await queryOne<{ status: string; amount_paid: number }>(conn, 'SELECT status, amount_paid FROM procurement_orders WHERE id = ? FOR UPDATE', [id]);
      if (!po) throw notFound('Purchase order not found.');
      if (po.status !== 'ordered') throw unprocessable('Only purchase orders that have not been received can be cancelled.');
      if (po.amount_paid > 0) throw unprocessable('This purchase order has payments recorded. Settle them with the supplier first.');
      await execute(conn, `UPDATE procurement_orders SET status = 'cancelled' WHERE id = ?`, [id]);
      await audit(req, 'procurement.cancelled', 'procurement_order', id, undefined, conn);
    });
    return this.getOrder(id);
  },

  async recordPayment(id: number, input: z.infer<typeof supplierPaymentSchema>, req: Request) {
    await withTransaction(async (conn) => {
      const po = await queryOne<{ supplier_id: number; status: string; total_cost: number; amount_paid: number }>(
        conn,
        'SELECT supplier_id, status, total_cost, amount_paid FROM procurement_orders WHERE id = ? FOR UPDATE',
        [id],
      );
      if (!po) throw notFound('Purchase order not found.');
      if (po.status === 'cancelled') throw unprocessable('Cannot pay a cancelled purchase order.');
      const balance = round2(po.total_cost - po.amount_paid);
      if (input.amount - balance > 0.009) throw unprocessable(`Payment exceeds the balance due of ₹${balance.toFixed(2)}.`);
      await execute(
        conn,
        `INSERT INTO supplier_payments (procurement_order_id, supplier_id, amount, paid_on, method, reference, notes, recorded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, po.supplier_id, input.amount, input.paidOn, input.method, input.reference, input.notes, req.auth!.userId],
      );
      const paid = round2(po.amount_paid + input.amount);
      const status = paid + 0.009 >= po.total_cost ? 'paid' : 'partial';
      await execute(conn, 'UPDATE procurement_orders SET amount_paid = ?, payment_status = ? WHERE id = ?', [paid, status, id]);
      await audit(req, 'supplier_payment.recorded', 'procurement_order', id, { amount: input.amount, method: input.method }, conn);
    });
    return this.getOrder(id);
  },

  // ---------------------------------------------------------------- orchard
  async listHarvests(q: { page: number; limit: number; productId?: number }) {
    const page = toPage(q.page, q.limit);
    const where = q.productId ? 'WHERE h.product_id = ?' : '';
    const params = q.productId ? [q.productId] : [];
    const rows = await queryRows<Record<string, any>>(
      pool,
      `SELECT h.*, p.name AS product_name, p.unit, b.batch_code, b.quantity_remaining, u.full_name AS recorded_by_name
         FROM orchard_harvests h JOIN products p ON p.id = h.product_id
         LEFT JOIN product_batches b ON b.orchard_harvest_id = h.id
         LEFT JOIN users u ON u.id = h.recorded_by
         ${where}
        ORDER BY h.harvest_date DESC, h.id DESC LIMIT ? OFFSET ?`,
      [...params, page.limit, page.offset],
    );
    const total = await queryOne<{ n: number }>(pool, `SELECT COUNT(*) AS n FROM orchard_harvests h ${where}`, params);
    const summary = await queryRows<{ grade: string; total: number }>(
      pool,
      `SELECT grade, SUM(quantity) AS total FROM orchard_harvests WHERE harvest_date >= DATE_SUB(CURDATE(), INTERVAL 365 DAY)
        GROUP BY grade ORDER BY grade`,
    );
    return {
      data: rows.map((h) => ({
        id: h.id, harvestCode: h.harvest_code, productId: h.product_id, productName: h.product_name, unit: h.unit,
        orchardBlock: h.orchard_block, harvestDate: h.harvest_date, quantity: h.quantity, grade: h.grade, qualityNotes: h.quality_notes,
        brixLevel: h.brix_level, productionCost: h.production_cost, batchCode: h.batch_code, batchRemaining: h.quantity_remaining,
        recordedBy: h.recorded_by_name, createdAt: h.created_at,
      })),
      summary: summary.map((s) => ({ grade: s.grade, quantity: Number(s.total) })),
      meta: pageMeta(total?.n ?? 0, page),
    };
  },

  /** Record an orchard harvest: creates the harvest record, an orchard stock batch and a ledger entry. */
  async recordHarvest(input: z.infer<typeof harvestSchema>, req: Request) {
    const product = await queryOne<{ source_type: string; name: string }>(pool, 'SELECT source_type, name FROM products WHERE id = ?', [input.productId]);
    if (!product) throw badRequest('Product not found.');
    if (product.source_type !== 'orchard') {
      throw unprocessable(`${product.name} is an externally procured product. Record it through a purchase order.`);
    }
    if (new Date(`${input.harvestDate}T00:00:00`).getTime() > Date.now() + 86400_000) {
      throw badRequest('Harvest date cannot be in the future.');
    }
    const id = await withTransaction(async (conn) => {
      const code = generateCode('HV', new Date(`${input.harvestDate}T12:00:00`));
      const exists = await queryOne(conn, 'SELECT id FROM orchard_harvests WHERE harvest_code = ?', [code]);
      if (exists) throw conflict('Please retry: harvest code collision.');
      const result = await execute(
        conn,
        `INSERT INTO orchard_harvests (harvest_code, product_id, orchard_block, harvest_date, quantity, grade, quality_notes, brix_level,
                                       production_cost, recorded_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [code, input.productId, input.orchardBlock, input.harvestDate, input.quantity, input.grade, input.qualityNotes,
          input.brixLevel ?? null, input.productionCost ?? null, req.auth!.userId],
      );
      await inventoryService.receiveStock(
        conn,
        {
          productId: input.productId, quantity: input.quantity, batchSource: 'orchard', orchardHarvestId: result.insertId,
          unitCost: input.productionCost ? round2(input.productionCost / input.quantity) : null, grade: input.grade,
          qualityNotes: input.qualityNotes, receivedAt: new Date(`${input.harvestDate}T12:00:00`),
        },
        { type: 'harvest', referenceType: 'orchard_harvest', referenceId: result.insertId, reason: `Harvest ${code} (${input.orchardBlock})`, userId: req.auth!.userId },
      );
      await audit(req, 'orchard.harvest_recorded', 'orchard_harvest', result.insertId, { productId: input.productId, quantity: input.quantity }, conn);
      return result.insertId;
    });
    return (await this.listHarvests({ page: 1, limit: 1 })).data.find((h) => h.id === id) ?? { id };
  },
};
