import { z } from 'zod';
import { STAFF_ROLE_CODES } from '../config/rbac.js';
import { email, gstNumber, isoDate, money, optionalText, pagination, password, phone, quantity, trimmed } from './common.js';

export const inventoryListQuery = pagination.extend({
  search: z.string().trim().max(100).optional(),
  source: z.enum(['orchard', 'procured']).optional(),
  lowStock: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const batchListQuery = pagination.extend({
  productId: z.coerce.number().int().positive().optional(),
  source: z.enum(['orchard', 'procurement', 'adjustment']).optional(),
  activeOnly: z.enum(['true', 'false']).optional().transform((v) => v === 'true'),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const transactionListQuery = pagination.extend({
  productId: z.coerce.number().int().positive().optional(),
  type: z.enum(['harvest', 'procurement', 'sale', 'cancellation', 'return', 'adjustment', 'spoilage']).optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const adjustmentSchema = z
  .object({
    productId: z.coerce.number().int().positive(),
    batchId: z.coerce.number().int().positive().optional(),
    type: z.enum(['adjustment', 'spoilage']).default('adjustment'),
    quantityChange: z.coerce
      .number()
      .refine((n) => n !== 0, 'Quantity change cannot be zero.')
      .refine((n) => Math.abs(n) <= 1_000_000, 'Quantity is too large.')
      .transform((n) => Math.round(n * 1000) / 1000),
    reason: trimmed(3, 300, 'Reason'),
    unitCost: money.optional(),
    grade: optionalText(40),
  })
  .refine((d) => d.type !== 'spoilage' || d.quantityChange < 0, {
    path: ['quantityChange'],
    message: 'Spoilage must reduce stock (use a negative quantity).',
  });

export const thresholdSchema = z.object({ lowStockThreshold: z.coerce.number().min(0).max(1_000_000) });

export const harvestSchema = z.object({
  productId: z.coerce.number().int().positive(),
  orchardBlock: trimmed(1, 60, 'Orchard block'),
  harvestDate: isoDate,
  quantity,
  grade: trimmed(1, 40, 'Grade'),
  qualityNotes: optionalText(500),
  brixLevel: z.coerce.number().min(0).max(40).optional().nullable(),
  productionCost: money.optional().nullable(),
});

export const supplierSchema = z.object({
  name: trimmed(2, 150, 'Supplier name'),
  contactPerson: optionalText(120),
  phone: phone.optional().nullable().or(z.literal('').transform(() => null)),
  email: email.optional().nullable().or(z.literal('').transform(() => null)),
  gstNumber: gstNumber.optional().nullable().or(z.literal('').transform(() => null)),
  address: optionalText(300),
  city: optionalText(80),
  state: optionalText(80),
  fruitsSupplied: optionalText(300),
  paymentTerms: optionalText(100),
  isActive: z.boolean().default(true),
});

export const procurementOrderSchema = z.object({
  supplierId: z.coerce.number().int().positive(),
  orderDate: isoDate,
  expectedDate: isoDate.optional().nullable(),
  notes: optionalText(500),
  items: z
    .array(
      z.object({
        productId: z.coerce.number().int().positive(),
        quantity,
        unitCost: money,
        grade: optionalText(40),
        qualityNotes: optionalText(300),
        expiryDate: isoDate.optional().nullable(),
      }),
    )
    .min(1, 'Add at least one item.')
    .max(50),
});

export const procurementListQuery = pagination.extend({
  supplierId: z.coerce.number().int().positive().optional(),
  status: z.enum(['ordered', 'received', 'cancelled']).optional(),
  paymentStatus: z.enum(['unpaid', 'partial', 'paid']).optional(),
});

export const supplierPaymentSchema = z.object({
  amount: money.refine((n) => n > 0, 'Amount must be greater than zero.'),
  paidOn: isoDate,
  method: z.enum(['cash', 'bank_transfer', 'upi', 'cheque']),
  reference: optionalText(100),
  notes: optionalText(300),
});

export const expenseSchema = z.object({
  expenseDate: isoDate,
  category: z.enum(['orchard', 'transport', 'packaging', 'salaries', 'utilities', 'marketing', 'maintenance', 'other']),
  amount: money.refine((n) => n > 0, 'Amount must be greater than zero.'),
  description: trimmed(3, 300, 'Description'),
  reference: optionalText(100),
});

export const expenseListQuery = pagination.extend({
  from: isoDate.optional(),
  to: isoDate.optional(),
  category: z.string().max(30).optional(),
});

export const customerListQuery = pagination.extend({
  search: z.string().trim().max(100).optional(),
  type: z.enum(['retail', 'wholesale']).optional(),
  status: z.enum(['active', 'suspended']).optional(),
});

export const userStatusSchema = z.object({ status: z.enum(['active', 'suspended']) });

export const wholesaleReviewSchema = z.object({
  status: z.enum(['approved', 'rejected', 'suspended']),
  notes: optionalText(500),
});

export const wholesaleApplicationsQuery = pagination.extend({
  status: z.enum(['pending', 'approved', 'rejected', 'suspended']).optional(),
});

export const staffCreateSchema = z.object({
  fullName: trimmed(2, 120, 'Full name'),
  email,
  phone,
  password,
  roles: z.array(z.enum(STAFF_ROLE_CODES as [string, ...string[]])).min(1, 'Choose at least one role.'),
});

export const staffUpdateSchema = z.object({
  roles: z.array(z.enum(STAFF_ROLE_CODES as [string, ...string[]])).min(1, 'Choose at least one role.').optional(),
  status: z.enum(['active', 'suspended']).optional(),
});

export const reportRangeQuery = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
  period: z.enum(['daily', 'weekly', 'monthly']).default('daily'),
  channel: z.enum(['retail', 'wholesale']).optional(),
});

export const auditListQuery = pagination.extend({
  entityType: z.string().trim().max(50).optional(),
  action: z.string().trim().max(80).optional(),
  userId: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
});

export const quantitySchema = quantity;
