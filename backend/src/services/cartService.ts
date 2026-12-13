import { BUSINESS } from '../config/business.js';
import { withTransaction } from '../db/pool.js';
import { cartRepository } from '../repositories/cartRepository.js';
import { productRepository } from '../repositories/productRepository.js';
import { isApprovedWholesale, type AuthContext } from '../types/auth.js';
import { notFound, unprocessable } from '../utils/errors.js';
import { round2, round3 } from '../utils/helpers.js';
import { evaluateLine } from './lineRules.js';
import { orderTotals, type Channel } from './pricing.js';

export const channelFor = (auth: AuthContext): Channel => (isApprovedWholesale(auth) ? 'wholesale' : 'retail');

/** Validate a single product/quantity for this user before it goes into the cart. */
async function assertAddable(auth: AuthContext, productId: number, quantity: number) {
  const product = await productRepository.findById(productId);
  if (!product || !product.is_active) throw notFound('Product not found or no longer available.');
  const tiers = await productRepository.tiers([productId]);
  const channel = channelFor(auth);
  const evaluation = evaluateLine(product, tiers, quantity, channel, Number(product.quantity_on_hand ?? 0));
  if (evaluation.issues.length > 0) {
    throw unprocessable(evaluation.issues[0], { productId, issues: evaluation.issues });
  }
}

export const cartService = {
  async get(auth: AuthContext) {
    const channel = channelFor(auth);
    const cartId = await cartRepository.ensureCart(auth.userId);
    const items = await cartRepository.items(cartId);
    const productIds = items.map((i) => i.product_id);
    const [products, tiers] = await Promise.all([
      productRepository.findManyByIds(productIds),
      productRepository.tiers(productIds),
    ]);
    const byId = new Map(products.map((p) => [p.id, p]));

    const lines = items.flatMap((item) => {
      const p = byId.get(item.product_id);
      if (!p) return [];
      const evaluation = evaluateLine(p, tiers, item.quantity, channel, Number(p.quantity_on_hand ?? 0));
      return [
        {
          id: item.id,
          productId: p.id,
          name: p.name,
          slug: p.slug,
          sku: p.sku,
          image: p.primary_image,
          unit: p.unit,
          unitLabel: p.unit_label,
          sourceType: p.source_type,
          quantity: item.quantity,
          minOrderQty: channel === 'wholesale' ? Number(p.wholesale_min_qty ?? p.min_order_qty) : p.min_order_qty,
          qtyStep: p.qty_step,
          maxOrderQty: channel === 'wholesale' ? null : p.max_order_qty,
          retailPrice: p.price,
          compareAtPrice: p.compare_at_price,
          unitPrice: evaluation.unitPrice,
          lineTotal: evaluation.lineTotal,
          available: Number(p.quantity_on_hand ?? 0),
          issues: evaluation.issues,
          isPurchasable: evaluation.issues.length === 0,
        },
      ];
    });

    const purchasable = lines.filter((l) => l.isPurchasable);
    const totals = orderTotals(channel, purchasable.reduce((s, l) => s + l.lineTotal, 0));
    const messages: string[] = [];
    if (lines.some((l) => !l.isPurchasable)) messages.push('Some items need your attention before checkout.');
    if (channel === 'retail' && totals.subtotal > 0 && totals.subtotal < BUSINESS.retail.minimumOrderValue) {
      messages.push(`Minimum order value is ₹${BUSINESS.retail.minimumOrderValue}.`);
    }
    if (channel === 'retail' && totals.deliveryFee > 0) {
      messages.push(`Add ₹${round2(BUSINESS.retail.freeDeliveryThreshold - totals.subtotal)} more for free delivery.`);
    }

    return {
      channel,
      items: lines,
      itemCount: lines.length,
      ...totals,
      freeDeliveryThreshold: channel === 'retail' ? BUSINESS.retail.freeDeliveryThreshold : null,
      minimumOrderValue: channel === 'retail' ? BUSINESS.retail.minimumOrderValue : null,
      canCheckout:
        lines.length > 0 &&
        lines.every((l) => l.isPurchasable) &&
        (channel === 'wholesale' || totals.subtotal >= BUSINESS.retail.minimumOrderValue),
      messages,
    };
  },

  /** Adds to the existing quantity if the product is already in the cart. */
  async addItem(auth: AuthContext, productId: number, quantity: number) {
    const cartId = await cartRepository.ensureCart(auth.userId);
    const existing = await cartRepository.findItemByProduct(cartId, productId);
    const newQty = round3((existing?.quantity ?? 0) + quantity);
    await assertAddable(auth, productId, newQty);
    await cartRepository.upsertItem(cartId, productId, newQty);
    return this.get(auth);
  },

  async updateItem(auth: AuthContext, itemId: number, quantity: number) {
    const cartId = await cartRepository.ensureCart(auth.userId);
    const item = await cartRepository.findItem(cartId, itemId);
    if (!item) throw notFound('Cart item not found.');
    await assertAddable(auth, item.product_id, quantity);
    await cartRepository.updateQuantity(itemId, quantity);
    return this.get(auth);
  },

  async removeItem(auth: AuthContext, itemId: number) {
    const cartId = await cartRepository.ensureCart(auth.userId);
    const result = await cartRepository.removeItem(cartId, itemId);
    if (result.affectedRows === 0) throw notFound('Cart item not found.');
    return this.get(auth);
  },

  async clear(auth: AuthContext) {
    const cartId = await cartRepository.ensureCart(auth.userId);
    await cartRepository.clear(cartId);
    return this.get(auth);
  },

  /**
   * Merge a guest (browser-stored) cart into the account cart after login. Items that break a rule
   * are skipped and reported rather than failing the whole merge.
   */
  async merge(auth: AuthContext, items: { productId: number; quantity: number }[]) {
    const skipped: { productId: number; reason: string }[] = [];
    await withTransaction(async (conn) => {
      const cartId = await cartRepository.lockCart(auth.userId, conn);
      for (const item of items) {
        const existing = await cartRepository.findItemByProduct(cartId, item.productId, conn);
        const qty = round3(Math.max(existing?.quantity ?? 0, item.quantity));
        try {
          await assertAddable(auth, item.productId, qty);
          await cartRepository.upsertItem(cartId, item.productId, qty, conn);
        } catch (error) {
          skipped.push({ productId: item.productId, reason: (error as Error).message });
        }
      }
    });
    return { cart: await this.get(auth), skipped };
  },
};
