import { z } from 'zod';
import { ORDER_STATUSES, PAYMENT_STATUSES } from '../config/business.js';
import { email, isoDate, money, optionalText, pagination, phone, pincode, quantity, trimmed } from './common.js';

export const cartItemSchema = z.object({
  productId: z.coerce.number().int().positive(),
  quantity,
});

export const cartUpdateSchema = z.object({ quantity });

export const cartMergeSchema = z.object({
  items: z.array(cartItemSchema).max(50),
});

const inlineAddress = z.object({
  fullName: trimmed(2, 120, 'Full name'),
  phone,
  line1: trimmed(3, 200, 'Address line 1'),
  line2: optionalText(200),
  landmark: optionalText(120),
  city: trimmed(2, 80, 'City'),
  state: trimmed(2, 80, 'State'),
  pincode,
  label: trimmed(1, 40, 'Label').optional(),
  saveToAddressBook: z.boolean().optional().default(true),
});

export const checkoutSchema = z
  .object({
    contact: z.object({
      fullName: trimmed(2, 120, 'Full name'),
      email,
      phone,
    }),
    addressId: z.coerce.number().int().positive().optional(),
    address: inlineAddress.optional(),
    deliveryInstructions: optionalText(500),
    paymentMethod: z.literal('cod', { error: 'Only Cash on Delivery is available right now.' }).default('cod'),
  })
  .refine((d) => !!d.addressId !== !!d.address, {
    path: ['addressId'],
    message: 'Choose a saved address or enter a new delivery address.',
  });
export type CheckoutInput = z.infer<typeof checkoutSchema>;

export const idempotencyKeySchema = z
  .string({ error: 'Idempotency-Key header is required.' })
  .trim()
  .min(8, 'Idempotency-Key header is required.')
  .max(64)
  .regex(/^[A-Za-z0-9_-]+$/, 'Invalid Idempotency-Key header.');

export const orderListQuery = pagination.extend({
  status: z.enum(ORDER_STATUSES).optional(),
  paymentStatus: z.enum(PAYMENT_STATUSES).optional(),
  channel: z.enum(['retail', 'wholesale']).optional(),
  search: z.string().trim().max(100).optional(),
  from: isoDate.optional(),
  to: isoDate.optional(),
  customerId: z.coerce.number().int().positive().optional(),
});

export const statusUpdateSchema = z.object({
  status: z.enum(ORDER_STATUSES),
  note: optionalText(500),
});

export const cancelSchema = z.object({ reason: trimmed(3, 300, 'Reason') });

export const assignDeliverySchema = z.object({
  deliveryStaffId: z.coerce.number().int().positive(),
  notes: optionalText(500),
});

export const completeDeliverySchema = z
  .object({
    delivered: z.boolean(),
    cashCollected: z.boolean(),
    amountCollected: money.optional(),
    notes: optionalText(500),
  })
  .refine((d) => d.delivered || !d.cashCollected, {
    path: ['cashCollected'],
    message: 'Cash cannot be collected for an undelivered order.',
  });

export const returnRequestSchema = z.object({ reason: trimmed(5, 500, 'Reason') });

export const returnProcessSchema = z.object({
  status: z.enum(['approved', 'rejected', 'completed']),
  refundAmount: money.optional(),
  restock: z.boolean().optional().default(false),
  resolutionNote: optionalText(500),
});

export const returnListQuery = pagination.extend({
  status: z.enum(['requested', 'approved', 'rejected', 'completed']).optional(),
});

export const deliveryListQuery = z.object({
  status: z.enum(['active', 'completed', 'all']).default('active'),
});

export const quantityField = quantity;
