import { execute, pool, queryOne, queryRows, type Queryable } from '../db/pool.js';

export interface CartItemRow {
  id: number;
  cart_id: number;
  product_id: number;
  quantity: number;
}

export const cartRepository = {
  /** Return the user's cart id, creating the cart on first use. */
  async ensureCart(userId: number, db: Queryable = pool): Promise<number> {
    await execute(db, 'INSERT IGNORE INTO carts (user_id) VALUES (?)', [userId]);
    const row = await queryOne<{ id: number }>(db, 'SELECT id FROM carts WHERE user_id = ?', [userId]);
    return row!.id;
  },

  /** Lock the cart row: serialises concurrent checkouts / edits for the same user. */
  async lockCart(userId: number, db: Queryable): Promise<number> {
    // Take the exclusive lock first; INSERT IGNORE on an existing row would take a shared lock and
    // two concurrent checkouts upgrading S -> X locks deadlock each other.
    let row = await queryOne<{ id: number }>(db, 'SELECT id FROM carts WHERE user_id = ? FOR UPDATE', [userId]);
    if (!row) {
      await execute(db, 'INSERT IGNORE INTO carts (user_id) VALUES (?)', [userId]);
      row = await queryOne<{ id: number }>(db, 'SELECT id FROM carts WHERE user_id = ? FOR UPDATE', [userId]);
    }
    return row!.id;
  },

  items(cartId: number, db: Queryable = pool) {
    return queryRows<CartItemRow>(db, 'SELECT id, cart_id, product_id, quantity FROM cart_items WHERE cart_id = ? ORDER BY id', [cartId]);
  },

  findItem(cartId: number, itemId: number, db: Queryable = pool) {
    return queryOne<CartItemRow>(db, 'SELECT * FROM cart_items WHERE id = ? AND cart_id = ?', [itemId, cartId]);
  },

  findItemByProduct(cartId: number, productId: number, db: Queryable = pool) {
    return queryOne<CartItemRow>(db, 'SELECT * FROM cart_items WHERE cart_id = ? AND product_id = ?', [cartId, productId]);
  },

  async upsertItem(cartId: number, productId: number, quantity: number, db: Queryable = pool) {
    await execute(
      db,
      `INSERT INTO cart_items (cart_id, product_id, quantity) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE quantity = VALUES(quantity)`,
      [cartId, productId, quantity],
    );
  },

  updateQuantity(itemId: number, quantity: number, db: Queryable = pool) {
    return execute(db, 'UPDATE cart_items SET quantity = ? WHERE id = ?', [quantity, itemId]);
  },

  removeItem(cartId: number, itemId: number, db: Queryable = pool) {
    return execute(db, 'DELETE FROM cart_items WHERE id = ? AND cart_id = ?', [itemId, cartId]);
  },

  clear(cartId: number, db: Queryable = pool) {
    return execute(db, 'DELETE FROM cart_items WHERE cart_id = ?', [cartId]);
  },
};
