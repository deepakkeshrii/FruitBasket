import type { ProductRow, TierRow } from '../repositories/productRepository.js';
import { isMultipleOf, round2 } from '../utils/helpers.js';
import { wholesaleMinimum, wholesaleUnitPrice, type Channel } from './pricing.js';

export interface LineEvaluation {
  unitPrice: number;
  lineTotal: number;
  issues: string[];
  /** Hard violation of a business rule (as opposed to a stock problem). */
  ruleViolation: boolean;
}

const fmt = (n: number) => String(Number(n.toFixed(3)));

/**
 * Apply every sales rule to one cart/order line. Used by the cart (to show problems) and by
 * checkout (to reject the order), so both always agree. Prices always come from the database.
 */
export function evaluateLine(
  product: ProductRow,
  tiers: TierRow[],
  quantity: number,
  channel: Channel,
  available: number,
): LineEvaluation {
  const issues: string[] = [];
  let ruleViolation = false;
  let unitPrice = product.price;

  if (!product.is_active) {
    issues.push('This product is no longer available.');
    ruleViolation = true;
  }

  if (channel === 'wholesale') {
    const productTiers = tiers
      .filter((t) => t.product_id === product.id)
      .map((t) => ({ minQuantity: t.min_quantity, pricePerUnit: t.price_per_unit }));
    // Core business rule: wholesale buyers may only purchase own-orchard products.
    if (product.source_type !== 'orchard' || productTiers.length === 0) {
      issues.push('Wholesale accounts can only buy own-orchard apples. Externally procured fruits are retail-only.');
      ruleViolation = true;
    } else {
      const min = wholesaleMinimum(productTiers)!;
      const price = wholesaleUnitPrice(productTiers, quantity);
      if (price === null) {
        issues.push(`Minimum wholesale order is ${fmt(min)} ${product.unit}.`);
        ruleViolation = true;
      } else {
        unitPrice = price;
      }
    }
  } else {
    if (quantity + 1e-9 < product.min_order_qty) {
      issues.push(`Minimum order is ${fmt(product.min_order_qty)} ${product.unit}.`);
      ruleViolation = true;
    }
    if (product.max_order_qty && quantity - product.max_order_qty > 1e-9) {
      issues.push(`Maximum per order is ${fmt(product.max_order_qty)} ${product.unit}.`);
      ruleViolation = true;
    }
  }

  if (!isMultipleOf(quantity, product.qty_step)) {
    issues.push(`Quantity must be in steps of ${fmt(product.qty_step)} ${product.unit}.`);
    ruleViolation = true;
  }

  if (available <= 0) {
    issues.push('Out of stock.');
  } else if (quantity - available > 1e-9) {
    issues.push(`Only ${fmt(available)} ${product.unit} left in stock.`);
  }

  return { unitPrice, lineTotal: round2(unitPrice * quantity), issues, ruleViolation };
}
