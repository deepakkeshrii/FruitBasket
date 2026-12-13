/** Business rules that are configuration rather than data. */
export const BUSINESS = {
  currency: 'INR',
  retail: {
    /** Orders at or above this subtotal ship free. */
    freeDeliveryThreshold: 499,
    deliveryFee: 40,
    /** Smallest retail order subtotal accepted at checkout. */
    minimumOrderValue: 99,
  },
  wholesale: {
    deliveryFee: 0,
  },
  /** Customers can request a return this many days after delivery. */
  returnWindowDays: 2,
  /** Statuses in which a customer may still cancel their own order. */
  customerCancellableStatuses: ['pending', 'confirmed'] as const,
} as const;

export const ORDER_STATUSES = [
  'pending',
  'confirmed',
  'processing',
  'packed',
  'out_for_delivery',
  'delivered',
  'cancelled',
  'returned',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/**
 * Allowed manual status transitions. `out_for_delivery`/`delivered` are normally set by the delivery
 * workflow, but admins may also set them (e.g. counter pickup). `returned` happens via the returns workflow.
 */
export const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'cancelled'],
  processing: ['packed', 'cancelled'],
  packed: ['out_for_delivery', 'cancelled'],
  out_for_delivery: ['delivered', 'packed'],
  delivered: [],
  cancelled: [],
  returned: [],
};

export const PAYMENT_STATUSES = ['pending', 'collected', 'failed', 'refunded'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PRODUCT_UNITS = ['kg', 'piece', 'dozen', 'box'] as const;
export type ProductUnit = (typeof PRODUCT_UNITS)[number];
