// Shapes returned by the FruitBasket REST API (/api/v1). Keep in sync with backend services.

export type Unit = 'kg' | 'piece' | 'dozen' | 'box';
export type SourceType = 'orchard' | 'procured';
export type Channel = 'retail' | 'wholesale';
export type OrderStatus =
  | 'pending' | 'confirmed' | 'processing' | 'packed' | 'out_for_delivery' | 'delivered' | 'cancelled' | 'returned';
export type PaymentStatus = 'pending' | 'collected' | 'failed' | 'refunded';

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}
export interface Paged<T> {
  data: T[];
  meta: PageMeta;
}

export interface Category {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  imageUrl: string | null;
  sortOrder: number;
  isActive: boolean;
  productCount: number;
}

export interface ProductImage {
  id: number;
  url: string;
  altText: string;
  isPrimary: boolean;
}

export interface PriceTier {
  minQuantity: number;
  pricePerUnit: number;
}

export interface Product {
  id: number;
  sku: string;
  name: string;
  slug: string;
  shortDescription: string | null;
  description: string | null;
  sourceType: SourceType;
  origin: string | null;
  grade: string | null;
  qualityNotes: string | null;
  unit: Unit;
  unitLabel: string | null;
  price: number;
  compareAtPrice: number | null;
  discountPercent: number;
  minOrderQty: number;
  qtyStep: number;
  maxOrderQty: number | null;
  isActive: boolean;
  isFeatured: boolean;
  isSeasonal: boolean;
  category: { id: number; name: string; slug: string };
  stock: { available: number; inStock: boolean; lowStock: boolean; lowStockThreshold?: number };
  primaryImage: string | null;
  images: ProductImage[];
  unitsSold: number;
  rating: { average: number; count: number };
  wholesale: { eligible: boolean; minQuantity: number | null; tiers: PriceTier[] };
  createdAt: string;
  updatedAt: string;
}

export interface Harvest {
  code: string;
  productName: string;
  productSlug: string;
  orchardBlock: string;
  harvestDate: string;
  quantity: number;
  grade: string;
  brixLevel: number | null;
}

export interface Testimonial {
  id: number;
  customerName: string;
  location: string | null;
  rating: number;
  message: string;
  productName?: string;
}

export interface HomeData {
  latestHarvests: Harvest[];
  featured: Product[];
  apples: Product[];
  seasonal: Product[];
  bestSellers: Product[];
  offers: Product[];
  categories: Category[];
  testimonials: Testimonial[];
  stats: { activeProducts: number; happyCustomers: number; orchardHarvestKgThisYear: number };
}

export interface User {
  id: number;
  email: string;
  fullName: string;
  phone: string | null;
  roles: string[];
  permissions: string[];
  isStaff: boolean;
  channel: Channel;
  profile: { alternatePhone: string | null; dateOfBirth: string | null; newsletterOptIn: boolean } | null;
  wholesale: { businessName: string; status: 'pending' | 'approved' | 'rejected' | 'suspended'; reviewNotes: string | null } | null;
}

export interface Address {
  id: number;
  label: string;
  fullName: string;
  phone: string;
  line1: string;
  line2: string | null;
  landmark: string | null;
  city: string;
  state: string;
  pincode: string;
  isDefault: boolean;
}

export interface CartItem {
  id: number;
  productId: number;
  name: string;
  slug: string;
  sku: string;
  image: string | null;
  unit: Unit;
  unitLabel: string | null;
  sourceType: SourceType;
  quantity: number;
  minOrderQty: number;
  qtyStep: number;
  maxOrderQty: number | null;
  retailPrice: number;
  compareAtPrice: number | null;
  unitPrice: number;
  lineTotal: number;
  available: number;
  issues: string[];
  isPurchasable: boolean;
}

export interface Cart {
  channel: Channel;
  items: CartItem[];
  itemCount: number;
  subtotal: number;
  deliveryFee: number;
  discountTotal: number;
  grandTotal: number;
  freeDeliveryThreshold: number | null;
  minimumOrderValue: number | null;
  canCheckout: boolean;
  messages: string[];
}

export interface OrderSummary {
  id: number;
  orderNumber: string;
  channel: Channel;
  status: OrderStatus;
  paymentMethod: string;
  paymentStatus: PaymentStatus;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  userId: number;
  grandTotal: number;
  itemCount: number;
  image: string | null;
  deliveryStaff: string | null;
  city: string | null;
  placedAt: string;
  deliveredAt: string | null;
}

export interface OrderDetail {
  id: number;
  orderNumber: string;
  userId: number;
  channel: Channel;
  status: OrderStatus;
  paymentMethod: string;
  paymentStatus: PaymentStatus;
  customer: { name: string; email: string; phone: string };
  items: {
    id: number; productId: number; name: string; slug: string | null; sku: string; sourceType: SourceType; unit: Unit;
    quantity: number; unitPrice: number; lineTotal: number; image: string | null;
  }[];
  deliveryAddress: {
    fullName: string; phone: string; email: string; line1: string; line2: string | null; landmark: string | null;
    city: string; state: string; pincode: string; deliveryInstructions: string | null;
  } | null;
  totals: { subtotal: number; deliveryFee: number; discountTotal: number; grandTotal: number };
  cancelReason: string | null;
  placedAt: string;
  deliveredAt: string | null;
  cancelledAt: string | null;
  statusHistory: { id: number; fromStatus: string | null; toStatus: string; note: string | null; changedBy?: string | null; createdAt: string }[];
  payment: {
    method: string; provider: string | null; amount: number; amountCollected: number; amountRefunded: number; status: PaymentStatus;
    collectedAt: string | null; refundedAt: string | null; collectedBy?: string | null; notes?: string | null;
  } | null;
  delivery: {
    assignmentId: number; staffId?: number; staffName: string; staffPhone: string | null; status: string; assignedAt: string;
    startedAt: string | null; completedAt: string | null; notes?: string | null;
  } | null;
  returns: { id: number; reason: string; status: string; refundAmount: number; restocked: boolean; resolutionNote: string | null; createdAt: string; processedAt: string | null }[];
  canCancel: boolean;
  canRequestReturn: boolean;
  allowedTransitions?: OrderStatus[];
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}

// ---- reviews
export interface ReviewSummary {
  average: number;
  count: number;
  /** Count of approved reviews per star rating, keyed "1" to "5". */
  distribution: Record<string, number>;
}

export interface PublicReview {
  id: number;
  rating: number;
  title: string | null;
  body: string | null;
  reviewerName: string;
  verifiedPurchase: boolean;
  createdAt: string;
  reply: { text: string; repliedAt: string | null } | null;
  isMine: boolean;
}

export type ReviewStatus = 'pending' | 'approved' | 'rejected';

export interface MyReview {
  id: number;
  rating: number;
  title: string | null;
  body: string | null;
  status: ReviewStatus;
  moderationNote: string | null;
  reply: { text: string; repliedAt: string | null } | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewEligibility {
  eligible: boolean;
  reason: string | null;
  review: MyReview | null;
}
