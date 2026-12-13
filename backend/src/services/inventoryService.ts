import type { Request } from 'express';
import type { PoolConnection } from 'mysql2/promise';
import type { z } from 'zod';
import { execute, pool, queryOne, queryRows, withTransaction, type Queryable } from '../db/pool.js';
import { audit } from '../utils/audit.js';
import { conflict, notFound, unprocessable } from '../utils/errors.js';
import { escapeLike, generateCode, pageMeta, round3, toPage } from '../utils/helpers.js';
import type {
  adjustmentSchema,
  batchListQuery,
  inventoryListQuery,
  transactionListQuery,
} from '../validators/operationsValidators.js';

type TxType = 'harvest' | 'procurement' | 'sale' | 'cancellation' | 'return' | 'adjustment' | 'spoilage';

interface MovementContext {
  type: TxType;
  referenceType?: string | null;
  referenceId?: number | null;
  reason?: string | null;
  userId?: number | null;
}

/**
 * Lock inventory rows for the given products (ascending id order to avoid deadlocks) and return
 * a map of product_id -> quantity_on_hand. Missing rows are created first.
 */
export async function lockInventory(conn: PoolConnection, productIds: number[]): Promise<Map<number, number>> {
  const ids = [...new Set(productIds)].sort((a, b) => a - b);
  if (ids.length === 0) return new Map();
  const select = () =>
    queryRows<{ product_id: number; quantity_on_hand: number }>(
      conn,
      'SELECT product_id, quantity_on_hand FROM inventory WHERE product_id IN (?) ORDER BY product_id FOR UPDATE',
      [ids],
    );
  // Lock existing rows first (exclusive); only insert rows that are genuinely missing.
  let rows = await select();
  if (rows.length < ids.length) {
    const have = new Set(rows.map((r) => r.product_id));
    const missing = ids.filter((id) => !have.has(id));
    await execute(conn, `INSERT IGNORE INTO inventory (product_id) VALUES ${missing.map(() => '(?)').join(',')}`, missing);
    rows = await select();
  }
  return new Map(rows.map((r) => [r.product_id, Number(r.quantity_on_hand)]));
}

async function writeLedger(
  conn: Queryable,
  productId: number,
  batchId: number | null,
  change: number,
  balanceAfter: number,
  ctx: MovementContext,
) {
  await execute(
    conn,
    `INSERT INTO inventory_transactions (product_id, batch_id, type, quantity_change, balance_after, reference_type, reference_id, reason, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [productId, batchId, ctx.type, change, balanceAfter, ctx.referenceType ?? null, ctx.referenceId ?? null, ctx.reason ?? null, ctx.userId ?? null],
  );
}

async function setOnHand(conn: Queryable, productId: number, qty: number) {
  await execute(conn, 'UPDATE inventory SET quantity_on_hand = ? WHERE product_id = ?', [round3(qty), productId]);
}

export const inventoryService = {
  /**
   * Add stock as a new batch (harvest, procurement receipt or positive adjustment).
   * Must be called inside a transaction.
   */
  async receiveStock(
    conn: PoolConnection,
    input: {
      productId: number;
      quantity: number;
      batchSource: 'orchard' | 'procurement' | 'adjustment';
      orchardHarvestId?: number | null;
      procurementItemId?: number | null;
      unitCost?: number | null;
      grade?: string | null;
      qualityNotes?: string | null;
      expiryDate?: string | null;
      receivedAt?: Date;
    },
    ctx: MovementContext,
  ) {
    const stock = await lockInventory(conn, [input.productId]);
    const prefix = { orchard: 'ORC', procurement: 'PRC', adjustment: 'ADJ' }[input.batchSource];
    const batchCode = generateCode(prefix, input.receivedAt);
    const result = await execute(
      conn,
      `INSERT INTO product_batches (batch_code, product_id, source_type, orchard_harvest_id, procurement_item_id, quantity_received,
                                    quantity_remaining, unit_cost, grade, quality_notes, received_at, expiry_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        batchCode, input.productId, input.batchSource, input.orchardHarvestId ?? null, input.procurementItemId ?? null,
        input.quantity, input.quantity, input.unitCost ?? null, input.grade ?? null, input.qualityNotes ?? null,
        input.receivedAt ?? new Date(), input.expiryDate ?? null,
      ],
    );
    const balance = round3((stock.get(input.productId) ?? 0) + input.quantity);
    await setOnHand(conn, input.productId, balance);
    await writeLedger(conn, input.productId, result.insertId, input.quantity, balance, ctx);
    return { batchId: result.insertId, batchCode, balance };
  },

  /**
   * Remove stock FIFO across batches (earliest expiry / oldest receipt first).
   * Caller must already hold the inventory row lock (via lockInventory) and pass the current balance.
   * Throws 409 if stock is insufficient — this is what prevents overselling.
   */
  async deductStock(
    conn: PoolConnection,
    productId: number,
    quantity: number,
    currentBalance: number,
    ctx: MovementContext,
    preferredBatchId?: number,
  ): Promise<number> {
    if (quantity - currentBalance > 1e-9) {
      throw conflict('Not enough stock available.', { productId, available: currentBalance, requested: quantity });
    }
    const batches = await queryRows<{ id: number; quantity_remaining: number }>(
      conn,
      `SELECT id, quantity_remaining FROM product_batches
        WHERE product_id = ? AND quantity_remaining > 0 ${preferredBatchId ? 'AND id = ?' : ''}
        ORDER BY expiry_date IS NULL, expiry_date, received_at, id
        FOR UPDATE`,
      preferredBatchId ? [productId, preferredBatchId] : [productId],
    );
    if (preferredBatchId) {
      const batch = batches[0];
      if (!batch) throw notFound('Batch not found or already empty.');
      if (quantity - batch.quantity_remaining > 1e-9) {
        throw unprocessable(`That batch only has ${batch.quantity_remaining} remaining.`);
      }
    }

    let remaining = quantity;
    let balance = currentBalance;
    for (const batch of batches) {
      if (remaining <= 1e-9) break;
      const take = round3(Math.min(remaining, Number(batch.quantity_remaining)));
      await execute(conn, 'UPDATE product_batches SET quantity_remaining = quantity_remaining - ? WHERE id = ?', [take, batch.id]);
      balance = round3(balance - take);
      remaining = round3(remaining - take);
      await writeLedger(conn, productId, batch.id, -take, balance, ctx);
    }
    // Stock not tracked in any batch (legacy/manual data): still deduct from the product total.
    if (remaining > 1e-9) {
      balance = round3(balance - remaining);
      await writeLedger(conn, productId, null, -remaining, balance, ctx);
    }
    await setOnHand(conn, productId, balance);
    return balance;
  },

  /**
   * Reverse the stock movements recorded for a reference (e.g. an order) back into their original batches.
   * Idempotent: does nothing if a reversal of the given type was already recorded.
   */
  async restoreStock(
    conn: PoolConnection,
    referenceType: string,
    referenceId: number,
    type: 'cancellation' | 'return',
    userId: number | null,
    reason: string,
  ) {
    const already = await queryOne(
      conn,
      `SELECT id FROM inventory_transactions WHERE reference_type = ? AND reference_id = ? AND type IN ('cancellation','return') LIMIT 1`,
      [referenceType, referenceId],
    );
    if (already) return;

    const movements = await queryRows<{ product_id: number; batch_id: number | null; quantity_change: number }>(
      conn,
      `SELECT product_id, batch_id, quantity_change FROM inventory_transactions
        WHERE reference_type = ? AND reference_id = ? AND type = 'sale' ORDER BY id`,
      [referenceType, referenceId],
    );
    if (movements.length === 0) return;
    const balances = await lockInventory(conn, movements.map((m) => m.product_id));

    for (const m of movements) {
      const qty = Math.abs(Number(m.quantity_change));
      if (m.batch_id) {
        await execute(conn, 'UPDATE product_batches SET quantity_remaining = quantity_remaining + ? WHERE id = ?', [qty, m.batch_id]);
      }
      const balance = round3((balances.get(m.product_id) ?? 0) + qty);
      balances.set(m.product_id, balance);
      await writeLedger(conn, m.product_id, m.batch_id, qty, balance, { type, referenceType, referenceId, reason, userId });
    }
    for (const [productId, balance] of balances) await setOnHand(conn, productId, balance);
  },

  /** Manual stock adjustment or spoilage write-off by an inventory manager. */
  async adjust(input: z.infer<typeof adjustmentSchema>, req: Request) {
    const product = await queryOne<{ id: number; name: string; source_type: string }>(
      pool,
      'SELECT id, name, source_type FROM products WHERE id = ?',
      [input.productId],
    );
    if (!product) throw notFound('Product not found.');

    return withTransaction(async (conn) => {
      const ctx: MovementContext = {
        type: input.type,
        referenceType: 'adjustment',
        reason: input.reason,
        userId: req.auth!.userId,
      };
      let balance: number;
      if (input.quantityChange > 0) {
        ({ balance } = await this.receiveStock(
          conn,
          {
            productId: input.productId,
            quantity: input.quantityChange,
            batchSource: 'adjustment',
            unitCost: input.unitCost ?? null,
            grade: input.grade ?? null,
            qualityNotes: input.reason,
          },
          ctx,
        ));
      } else {
        const stock = await lockInventory(conn, [input.productId]);
        balance = await this.deductStock(conn, input.productId, Math.abs(input.quantityChange), stock.get(input.productId) ?? 0, ctx, input.batchId);
      }
      await audit(
        req,
        `inventory.${input.type}`,
        'product',
        input.productId,
        { quantityChange: input.quantityChange, reason: input.reason, batchId: input.batchId ?? null, balanceAfter: balance },
        conn,
      );
      return { productId: input.productId, quantityOnHand: balance };
    });
  },

  async setThreshold(productId: number, threshold: number, req: Request) {
    const result = await execute(pool, 'UPDATE inventory SET low_stock_threshold = ? WHERE product_id = ?', [threshold, productId]);
    if (result.affectedRows === 0) throw notFound('Inventory record not found.');
    await audit(req, 'inventory.threshold_updated', 'product', productId, { lowStockThreshold: threshold });
  },

  // ---- Queries ----
  async list(q: z.infer<typeof inventoryListQuery>) {
    const page = toPage(q.page, q.limit, 200);
    const where: string[] = [];
    const params: unknown[] = [];
    if (q.search) {
      const like = `%${escapeLike(q.search)}%`;
      where.push('(p.name LIKE ? OR p.sku LIKE ?)');
      params.push(like, like);
    }
    if (q.source) {
      where.push('p.source_type = ?');
      params.push(q.source);
    }
    if (q.lowStock) where.push('COALESCE(i.quantity_on_hand, 0) <= COALESCE(i.low_stock_threshold, 0)');
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

    const rows = await queryRows<{
      product_id: number; sku: string; name: string; unit: string; source_type: string; is_active: number; category_name: string;
      quantity_on_hand: number; low_stock_threshold: number; active_batches: number; stock_value: number | null;
      last_movement_at: Date | null; price: number;
    }>(
      pool,
      `SELECT p.id AS product_id, p.sku, p.name, p.unit, p.source_type, p.is_active, p.price, c.name AS category_name,
              COALESCE(i.quantity_on_hand, 0) AS quantity_on_hand, COALESCE(i.low_stock_threshold, 0) AS low_stock_threshold,
              (SELECT COUNT(*) FROM product_batches b WHERE b.product_id = p.id AND b.quantity_remaining > 0) AS active_batches,
              (SELECT SUM(b.quantity_remaining * COALESCE(b.unit_cost, 0)) FROM product_batches b WHERE b.product_id = p.id) AS stock_value,
              (SELECT MAX(t.created_at) FROM inventory_transactions t WHERE t.product_id = p.id) AS last_movement_at
         FROM products p
         JOIN categories c ON c.id = p.category_id
         LEFT JOIN inventory i ON i.product_id = p.id
         ${whereSql}
        ORDER BY (COALESCE(i.quantity_on_hand, 0) <= COALESCE(i.low_stock_threshold, 0)) DESC, p.name
        LIMIT ? OFFSET ?`,
      [...params, page.limit, page.offset],
    );
    const total = await queryOne<{ n: number }>(
      pool,
      `SELECT COUNT(*) AS n FROM products p LEFT JOIN inventory i ON i.product_id = p.id ${whereSql}`,
      params,
    );
    return {
      data: rows.map((r) => ({
        productId: r.product_id,
        sku: r.sku,
        name: r.name,
        unit: r.unit,
        sourceType: r.source_type,
        category: r.category_name,
        isActive: !!r.is_active,
        price: r.price,
        quantityOnHand: Number(r.quantity_on_hand),
        lowStockThreshold: Number(r.low_stock_threshold),
        isLowStock: Number(r.quantity_on_hand) <= Number(r.low_stock_threshold),
        activeBatches: r.active_batches,
        stockValueAtCost: Number(r.stock_value ?? 0),
        lastMovementAt: r.last_movement_at,
      })),
      meta: pageMeta(total?.n ?? 0, page),
    };
  },

  async batches(q: z.infer<typeof batchListQuery>) {
    const page = toPage(q.page, q.limit, 200);
    const where: string[] = [];
    const params: unknown[] = [];
    if (q.productId) {
      where.push('b.product_id = ?');
      params.push(q.productId);
    }
    if (q.source) {
      where.push('b.source_type = ?');
      params.push(q.source);
    }
    if (q.activeOnly) where.push('b.quantity_remaining > 0');
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await queryRows<Record<string, unknown>>(
      pool,
      `SELECT b.*, p.name AS product_name, p.unit, oh.harvest_code, oh.orchard_block, po.po_number, s.name AS supplier_name
         FROM product_batches b
         JOIN products p ON p.id = b.product_id
         LEFT JOIN orchard_harvests oh ON oh.id = b.orchard_harvest_id
         LEFT JOIN procurement_items pi ON pi.id = b.procurement_item_id
         LEFT JOIN procurement_orders po ON po.id = pi.procurement_order_id
         LEFT JOIN suppliers s ON s.id = po.supplier_id
         ${whereSql}
        ORDER BY b.received_at DESC, b.id DESC
        LIMIT ? OFFSET ?`,
      [...params, page.limit, page.offset],
    );
    const total = await queryOne<{ n: number }>(pool, `SELECT COUNT(*) AS n FROM product_batches b ${whereSql}`, params);
    return {
      data: rows.map((b) => ({
        id: b.id,
        batchCode: b.batch_code,
        productId: b.product_id,
        productName: b.product_name,
        unit: b.unit,
        sourceType: b.source_type,
        quantityReceived: b.quantity_received,
        quantityRemaining: b.quantity_remaining,
        unitCost: b.unit_cost,
        grade: b.grade,
        qualityNotes: b.quality_notes,
        receivedAt: b.received_at,
        expiryDate: b.expiry_date,
        harvestCode: b.harvest_code,
        orchardBlock: b.orchard_block,
        poNumber: b.po_number,
        supplierName: b.supplier_name,
      })),
      meta: pageMeta(total?.n ?? 0, page),
    };
  },

  async transactions(q: z.infer<typeof transactionListQuery>) {
    const page = toPage(q.page, q.limit, 200);
    const where: string[] = [];
    const params: unknown[] = [];
    if (q.productId) {
      where.push('t.product_id = ?');
      params.push(q.productId);
    }
    if (q.type) {
      where.push('t.type = ?');
      params.push(q.type);
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const rows = await queryRows<Record<string, unknown>>(
      pool,
      `SELECT t.*, p.name AS product_name, p.unit, b.batch_code, u.full_name AS created_by_name
         FROM inventory_transactions t
         JOIN products p ON p.id = t.product_id
         LEFT JOIN product_batches b ON b.id = t.batch_id
         LEFT JOIN users u ON u.id = t.created_by
         ${whereSql}
        ORDER BY t.id DESC LIMIT ? OFFSET ?`,
      [...params, page.limit, page.offset],
    );
    const total = await queryOne<{ n: number }>(pool, `SELECT COUNT(*) AS n FROM inventory_transactions t ${whereSql}`, params);
    return {
      data: rows.map((t) => ({
        id: t.id,
        productId: t.product_id,
        productName: t.product_name,
        unit: t.unit,
        batchCode: t.batch_code,
        type: t.type,
        quantityChange: t.quantity_change,
        balanceAfter: t.balance_after,
        referenceType: t.reference_type,
        referenceId: t.reference_id,
        reason: t.reason,
        createdBy: t.created_by_name,
        createdAt: t.created_at,
      })),
      meta: pageMeta(total?.n ?? 0, page),
    };
  },

  async lowStock(limit = 10) {
    return queryRows<{ product_id: number; name: string; unit: string; quantity_on_hand: number; low_stock_threshold: number }>(
      pool,
      `SELECT p.id AS product_id, p.name, p.unit, i.quantity_on_hand, i.low_stock_threshold
         FROM inventory i JOIN products p ON p.id = i.product_id
        WHERE p.is_active = 1 AND i.quantity_on_hand <= i.low_stock_threshold
        ORDER BY (i.quantity_on_hand / NULLIF(i.low_stock_threshold, 0)) ASC, p.name
        LIMIT ?`,
      [limit],
    );
  },
};
