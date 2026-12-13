'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api } from '@/lib/api/client';
import { useAuth } from '@/features/auth/AuthProvider';
import type { Cart, CartItem, Paged, Product } from '@/types';

/**
 * Logged-in shoppers use the persistent server cart (prices and rules are enforced by the API).
 * Guests keep a small cart in localStorage; it is merged into the account cart on login.
 * Guest totals are a preview only — the server recalculates everything at checkout.
 */
const GUEST_KEY = 'fb_guest_cart';
const RETAIL_PREVIEW = { freeDeliveryThreshold: 499, deliveryFee: 40, minimumOrderValue: 99 };

type GuestLine = { productId: number; quantity: number };

interface CartState {
  cart: Cart | null;
  loading: boolean;
  count: number;
  isGuest: boolean;
  add: (product: Pick<Product, 'id' | 'name'>, quantity: number) => Promise<void>;
  update: (item: CartItem, quantity: number) => Promise<void>;
  remove: (item: CartItem) => Promise<void>;
  clear: () => Promise<void>;
  refresh: () => Promise<void>;
}

const CartContext = createContext<CartState | null>(null);

const readGuest = (): GuestLine[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(GUEST_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((l) => Number.isFinite(l?.productId) && l?.quantity > 0) : [];
  } catch {
    return [];
  }
};
const writeGuest = (lines: GuestLine[]) => localStorage.setItem(GUEST_KEY, JSON.stringify(lines));

async function buildGuestCart(lines: GuestLine[]): Promise<Cart> {
  let products: Product[] = [];
  if (lines.length) {
    const res = await api.get<Paged<Product>>('/products', { ids: lines.map((l) => l.productId).join(','), limit: 100 });
    products = res.data;
  }
  const items: CartItem[] = lines.flatMap((l) => {
    const p = products.find((x) => x.id === l.productId);
    if (!p) return [];
    const issues: string[] = [];
    if (p.stock.available <= 0) issues.push('Out of stock.');
    else if (l.quantity > p.stock.available) issues.push(`Only ${p.stock.available} ${p.unit} left in stock.`);
    return [{
      id: p.id, productId: p.id, name: p.name, slug: p.slug, sku: p.sku, image: p.primaryImage, unit: p.unit, unitLabel: p.unitLabel,
      sourceType: p.sourceType, quantity: l.quantity, minOrderQty: p.minOrderQty, qtyStep: p.qtyStep, maxOrderQty: p.maxOrderQty,
      retailPrice: p.price, compareAtPrice: p.compareAtPrice, unitPrice: p.price, lineTotal: Math.round(p.price * l.quantity * 100) / 100,
      available: p.stock.available, issues, isPurchasable: issues.length === 0,
    }];
  });
  const subtotal = Math.round(items.filter((i) => i.isPurchasable).reduce((s, i) => s + i.lineTotal, 0) * 100) / 100;
  const deliveryFee = subtotal > 0 && subtotal < RETAIL_PREVIEW.freeDeliveryThreshold ? RETAIL_PREVIEW.deliveryFee : 0;
  return {
    channel: 'retail', items, itemCount: items.length, subtotal, deliveryFee, discountTotal: 0, grandTotal: subtotal + deliveryFee,
    freeDeliveryThreshold: RETAIL_PREVIEW.freeDeliveryThreshold, minimumOrderValue: RETAIL_PREVIEW.minimumOrderValue,
    canCheckout: items.length > 0 && items.every((i) => i.isPurchasable) && subtotal >= RETAIL_PREVIEW.minimumOrderValue,
    messages: deliveryFee > 0 ? [`Add ₹${RETAIL_PREVIEW.freeDeliveryThreshold - subtotal} more for free delivery.`] : [],
  };
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const [cart, setCart] = useState<Cart | null>(null);
  const [loading, setLoading] = useState(true);
  const mergedFor = useRef<number | null>(null);
  const isGuest = !user;

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      if (user) {
        const res = await api.get<{ data: Cart }>('/cart');
        setCart(res.data);
      } else {
        setCart(await buildGuestCart(readGuest()));
      }
    } catch {
      setCart(null);
    } finally {
      setLoading(false);
    }
  }, [user]);

  // On login, move the guest cart into the account cart once.
  useEffect(() => {
    if (authLoading) return;
    (async () => {
      if (user && mergedFor.current !== user.id) {
        mergedFor.current = user.id;
        const guest = readGuest();
        if (guest.length) {
          try {
            await api.post('/cart/merge', { items: guest });
          } finally {
            writeGuest([]);
          }
        }
      }
      if (!user) mergedFor.current = null;
      await refresh();
    })();
  }, [user, authLoading, refresh]);

  const add = useCallback(
    async (product: Pick<Product, 'id' | 'name'>, quantity: number) => {
      if (user) {
        const res = await api.post<{ data: Cart }>('/cart/items', { productId: product.id, quantity });
        setCart(res.data);
      } else {
        const lines = readGuest();
        const line = lines.find((l) => l.productId === product.id);
        if (line) line.quantity = Math.round((line.quantity + quantity) * 1000) / 1000;
        else lines.push({ productId: product.id, quantity });
        writeGuest(lines);
        setCart(await buildGuestCart(lines));
      }
    },
    [user],
  );

  const update = useCallback(
    async (item: CartItem, quantity: number) => {
      if (user) {
        const res = await api.put<{ data: Cart }>(`/cart/items/${item.id}`, { quantity });
        setCart(res.data);
      } else {
        const lines = readGuest().map((l) => (l.productId === item.productId ? { ...l, quantity } : l));
        writeGuest(lines);
        setCart(await buildGuestCart(lines));
      }
    },
    [user],
  );

  const remove = useCallback(
    async (item: CartItem) => {
      if (user) {
        const res = await api.delete<{ data: Cart }>(`/cart/items/${item.id}`);
        setCart(res.data);
      } else {
        const lines = readGuest().filter((l) => l.productId !== item.productId);
        writeGuest(lines);
        setCart(await buildGuestCart(lines));
      }
    },
    [user],
  );

  const clear = useCallback(async () => {
    if (user) setCart((await api.delete<{ data: Cart }>('/cart')).data);
    else {
      writeGuest([]);
      setCart(await buildGuestCart([]));
    }
  }, [user]);

  const value = useMemo<CartState>(
    () => ({ cart, loading, count: cart?.items.length ?? 0, isGuest, add, update, remove, clear, refresh }),
    [cart, loading, isGuest, add, update, remove, clear, refresh],
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside <CartProvider>');
  return ctx;
}
