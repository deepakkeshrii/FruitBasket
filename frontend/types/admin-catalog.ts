// Admin-only API shapes for catalogue, inventory, orchard and procurement. Mirrors backend/src/services.

import type { PriceTier, SourceType, Unit } from '@/types';

export interface InventoryRow {
  productId: number;
  sku: string;
  name: string;
  unit: Unit;
  sourceType: SourceType;
  category: string;
  isActive: boolean;
  price: number;
  quantityOnHand: number;
  lowStockThreshold: number;
  isLowStock: boolean;
  activeBatches: number;
  stockValueAtCost: number;
  lastMovementAt: string | null;
}

export interface StockBatch {
  id: number;
  batchCode: string;
  productId: number;
  productName: string;
  unit: Unit;
  sourceType: 'orchard' | 'procurement' | 'adjustment';
  quantityReceived: number;
  quantityRemaining: number;
  unitCost: number | null;
  grade: string | null;
  qualityNotes: string | null;
  receivedAt: string;
  expiryDate: string | null;
  harvestCode: string | null;
  orchardBlock: string | null;
  poNumber: string | null;
  supplierName: string | null;
}

export type StockTxType = 'harvest' | 'procurement' | 'sale' | 'cancellation' | 'return' | 'adjustment' | 'spoilage';

export interface StockTransaction {
  id: number;
  productId: number;
  productName: string;
  unit: Unit;
  batchCode: string | null;
  type: StockTxType;
  quantityChange: number;
  balanceAfter: number;
  referenceType: string | null;
  referenceId: number | null;
  reason: string | null;
  createdBy: string | null;
  createdAt: string;
}

export interface HarvestRecord {
  id: number;
  harvestCode: string;
  productId: number;
  productName: string;
  unit: Unit;
  orchardBlock: string;
  harvestDate: string;
  quantity: number;
  grade: string;
  qualityNotes: string | null;
  brixLevel: number | null;
  productionCost: number | null;
  batchCode: string | null;
  batchRemaining: number | null;
  recordedBy: string | null;
  createdAt: string;
}

export interface Supplier {
  id: number;
  name: string;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  gstNumber: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  fruitsSupplied: string | null;
  paymentTerms: string | null;
  isActive: boolean;
  totalPurchased: number;
  totalPaid: number;
  outstanding: number;
  orderCount: number;
  createdAt: string;
}

export type PoStatus = 'ordered' | 'received' | 'cancelled';
export type PoPaymentStatus = 'unpaid' | 'partial' | 'paid';
export type SupplierPaymentMethod = 'cash' | 'bank_transfer' | 'upi' | 'cheque';

export interface PurchaseOrderSummary {
  id: number;
  poNumber: string;
  supplierId: number;
  supplierName: string;
  orderDate: string;
  expectedDate: string | null;
  receivedAt: string | null;
  status: PoStatus;
  totalCost: number;
  amountPaid: number;
  balanceDue: number;
  paymentStatus: PoPaymentStatus;
  itemCount: number;
  itemsSummary: string | null;
  notes: string | null;
  createdAt: string;
}

export interface SupplierPayment {
  id: number;
  amount: number;
  paidOn: string;
  method: SupplierPaymentMethod;
  reference: string | null;
  notes: string | null;
}

export interface SupplierDetail extends Supplier {
  orders: PurchaseOrderSummary[];
  payments: (SupplierPayment & { poNumber: string })[];
}

export interface PurchaseOrderItem {
  id: number;
  productId: number;
  productName: string;
  unit: Unit;
  quantity: number;
  unitCost: number;
  lineTotal: number;
  grade: string | null;
  qualityNotes: string | null;
  expiryDate: string | null;
  batchCode: string | null;
  batchRemaining: number | null;
}

export interface PurchaseOrderDetail extends Omit<PurchaseOrderSummary, 'itemCount' | 'itemsSummary'> {
  supplierPhone: string | null;
  createdBy: string | null;
  items: PurchaseOrderItem[];
  payments: (SupplierPayment & { recordedBy: string | null })[];
}

export interface WholesalePricing {
  productId: number;
  productName: string;
  unit: Unit;
  retailPrice: number;
  sourceType: SourceType;
  tiers: PriceTier[];
}

/** Today's date as YYYY-MM-DD in the browser's local time zone. */
export function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Convert an API date (date-only columns arrive as UTC timestamps) to a YYYY-MM-DD local date for inputs. */
export function toDateInput(v: string | null | undefined) {
  if (!v) return '';
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const PAYMENT_METHOD_LABEL: Record<SupplierPaymentMethod, string> = {
  cash: 'Cash',
  bank_transfer: 'Bank transfer',
  upi: 'UPI',
  cheque: 'Cheque',
};
