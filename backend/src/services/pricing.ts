import { BUSINESS } from '../config/business.js';
import { round2 } from '../utils/helpers.js';

export type Channel = 'retail' | 'wholesale';

export interface PriceTier {
  minQuantity: number;
  pricePerUnit: number;
}

/** Choose the best wholesale tier for a quantity: the highest tier whose minimum is met. */
export function wholesaleUnitPrice(tiers: PriceTier[], quantity: number): number | null {
  const eligible = tiers.filter((t) => quantity + 1e-9 >= t.minQuantity).sort((a, b) => b.minQuantity - a.minQuantity);
  return eligible[0]?.pricePerUnit ?? null;
}

export const wholesaleMinimum = (tiers: PriceTier[]): number | null =>
  tiers.length ? Math.min(...tiers.map((t) => t.minQuantity)) : null;

export function deliveryFeeFor(channel: Channel, subtotal: number): number {
  if (channel === 'wholesale') return BUSINESS.wholesale.deliveryFee;
  if (subtotal <= 0) return 0;
  return subtotal >= BUSINESS.retail.freeDeliveryThreshold ? 0 : BUSINESS.retail.deliveryFee;
}

export function orderTotals(channel: Channel, subtotal: number) {
  const s = round2(subtotal);
  const deliveryFee = deliveryFeeFor(channel, s);
  return { subtotal: s, deliveryFee, discountTotal: 0, grandTotal: round2(s + deliveryFee) };
}
