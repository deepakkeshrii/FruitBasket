import type { OrderStatus, PaymentStatus, Unit } from '@/types';

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2, minimumFractionDigits: 0 });
const inrWhole = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

/** Whole rupees show without decimals (₹189); fractional amounts always show paise (₹94.50). */
const inr2 = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const formatPrice = (n: number | null | undefined) => (n == null ? '—' : Number.isInteger(n) ? inr.format(n) : inr2.format(n));
export const formatPriceWhole = (n: number | null | undefined) => (n == null ? '—' : inrWhole.format(n));
export const formatNumber = (n: number, digits = 0) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: digits }).format(n);

/** "2.5 kg", "1 dozen", "3 boxes" */
export function formatQty(qty: number, unit: Unit | string) {
  const q = Number(qty.toFixed(3));
  if (unit === 'kg') return `${q} kg`;
  if (unit === 'dozen') return `${q} dozen`;
  if (unit === 'box') return `${q} ${q === 1 ? 'box' : 'boxes'}`;
  return `${q} ${q === 1 ? 'pc' : 'pcs'}`;
}

export const perUnit = (unit: Unit | string, label?: string | null) => (label ? label : unit === 'piece' ? 'piece' : unit);

export function formatDate(d: string | Date | null | undefined, withTime = false) {
  if (!d) return '—';
  const date = typeof d === 'string' ? new Date(d) : d;
  return date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
  });
}

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  pending: 'Order placed',
  confirmed: 'Confirmed',
  processing: 'Being prepared',
  packed: 'Packed',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  returned: 'Returned',
};

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  pending: 'Pay on delivery',
  collected: 'Paid (cash)',
  failed: 'Not collected',
  refunded: 'Refunded',
};

export const statusTone = (s: string) =>
  ({
    pending: 'warning', confirmed: 'info', processing: 'info', packed: 'info', out_for_delivery: 'primary',
    delivered: 'success', cancelled: 'secondary', returned: 'secondary', collected: 'success', failed: 'danger',
    refunded: 'secondary', approved: 'success', rejected: 'danger', suspended: 'danger', requested: 'warning',
    completed: 'success', active: 'success', ordered: 'warning', received: 'success', paid: 'success', partial: 'warning', unpaid: 'danger',
  })[s] ?? 'secondary';

export const humanize = (s: string) => s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

export function newIdempotencyKey() {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID().replace(/-/g, '')
    : `${Date.now()}${Math.random().toString(36).slice(2)}`;
}
