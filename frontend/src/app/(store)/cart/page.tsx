'use client';

import Link from 'next/link';
import { useState } from 'react';
import { EmptyState, ErrorAlert, Loading } from '@/components/common/Feedback';
import { Icon } from '@/components/common/Icon';
import { useToast } from '@/components/common/Toast';
import { QuantityStepper } from '@/components/products/QuantityStepper';
import { useCart } from '@/features/cart/CartProvider';
import { errorMessage } from '@/lib/api/client';
import { formatPrice, formatQty, perUnit } from '@/lib/utils/format';
import type { CartItem } from '@/types';

export default function CartPage() {
  const { cart, loading, isGuest, update, remove, refresh } = useCart();
  const toast = useToast();
  const [busyId, setBusyId] = useState<number | null>(null);

  async function run(item: CartItem, fn: () => Promise<void>) {
    setBusyId(item.id);
    try {
      await fn();
    } catch (e) {
      toast(errorMessage(e), 'danger');
      await refresh();
    } finally {
      setBusyId(null);
    }
  }

  if (loading && !cart) return <div className="container py-5"><Loading label="Loading your cart…" /></div>;
  if (!cart) return <div className="container py-5"><ErrorAlert message="We couldn't load your cart." onRetry={refresh} /></div>;
  if (!cart.items.length) {
    return (
      <div className="container py-5">
        <h1 className="visually-hidden">Your cart</h1>
        <EmptyState title="Your cart is empty" action={{ href: '/products', label: 'Browse fruit' }}>
          Fresh orchard apples and seasonal fruit are waiting.
        </EmptyState>
      </div>
    );
  }

  const blocked = cart.items.filter((i) => !i.isPurchasable);
  return (
    <div className="container py-4 py-lg-5">
      <h1 className="h2 mb-1">Your cart</h1>
      <p className="text-muted-fb mb-4">
        {cart.items.length} {cart.items.length === 1 ? 'item' : 'items'}
        {cart.channel === 'wholesale' && ' · wholesale prices applied'}
      </p>

      <div className="row g-4">
        <div className="col-lg-8">
          {blocked.length > 0 && (
            <div className="alert alert-warning" role="alert">
              {blocked.length === 1 ? 'One item needs' : `${blocked.length} items need`} your attention before checkout. Update the quantity or remove it.
            </div>
          )}
          <ul className="list-unstyled mb-0">
            {cart.items.map((item) => (
              <li key={item.id} className={`fb-panel mb-3 ${!item.isPurchasable ? 'border-warning' : ''}`}>
                <div className="d-flex gap-3">
                  <Link href={`/products/${item.slug}`} className="flex-shrink-0">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={item.image ?? '/favicon.svg'} alt="" width={88} height={88} className="rounded-3 bg-light object-fit-cover" />
                  </Link>
                  <div className="flex-grow-1 min-w-0">
                    <div className="d-flex justify-content-between gap-2 flex-wrap">
                      <div>
                        <Link href={`/products/${item.slug}`} className="fw-semibold text-body text-decoration-none">{item.name}</Link>
                        <div className="small text-muted-fb">
                          {formatPrice(item.unitPrice)} / {perUnit(item.unit, item.unitLabel)}
                          {item.unitPrice < item.retailPrice && (
                            <span className="ms-2 text-decoration-line-through">{formatPrice(item.retailPrice)}</span>
                          )}
                        </div>
                      </div>
                      <div className="fw-bold fs-5 text-nowrap">{formatPrice(item.lineTotal)}</div>
                    </div>
                    {item.issues.map((msg) => (
                      <div key={msg} className="small text-danger mt-1">{msg}</div>
                    ))}
                    <div className="d-flex align-items-center flex-wrap gap-3 mt-2">
                      <QuantityStepper
                        size="sm"
                        value={item.quantity}
                        min={item.minOrderQty}
                        step={item.qtyStep}
                        max={item.maxOrderQty}
                        disabled={busyId === item.id}
                        label={`Quantity of ${item.name}`}
                        onChange={(q) => q !== item.quantity && run(item, () => update(item, q))}
                      />
                      <span className="small text-muted-fb">{formatQty(item.quantity, item.unit)}</span>
                      <button type="button" className="btn btn-link btn-sm text-danger p-0 ms-auto" disabled={busyId === item.id} onClick={() => run(item, () => remove(item))}>
                        <Icon name="trash" size={16} /> Remove
                      </button>
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="col-lg-4">
          <div className="fb-panel position-sticky" style={{ top: '6rem' }}>
            <h2 className="h5 mb-3">Order summary</h2>
            <div className="fb-summary-row"><span>Subtotal</span><span>{formatPrice(cart.subtotal)}</span></div>
            {cart.discountTotal > 0 && (
              <div className="fb-summary-row text-success"><span>Savings</span><span>−{formatPrice(cart.discountTotal)}</span></div>
            )}
            <div className="fb-summary-row"><span>Delivery</span><span>{cart.deliveryFee ? formatPrice(cart.deliveryFee) : 'Free'}</span></div>
            <div className="fb-summary-row total"><span>Total</span><span>{formatPrice(cart.grandTotal)}</span></div>
            {cart.messages.map((m) => (
              <p key={m} className="small text-muted-fb mt-2 mb-0">{m}</p>
            ))}
            <p className="small mt-3 mb-3 d-flex gap-2 align-items-start">
              <Icon name="cash" size={18} /> Pay in cash when your order arrives.
            </p>
            {isGuest ? (
              <Link href="/login?next=/checkout" className="btn btn-primary w-100 btn-lg">Log in to check out</Link>
            ) : (
              <Link
                href="/checkout"
                className={`btn btn-primary w-100 btn-lg ${cart.canCheckout ? '' : 'disabled'}`}
                aria-disabled={!cart.canCheckout}
                tabIndex={cart.canCheckout ? undefined : -1}
              >
                Check out
              </Link>
            )}
            {isGuest && <p className="small text-muted-fb mt-2 mb-0 text-center">Your cart is kept when you log in or sign up.</p>}
            <Link href="/products" className="btn btn-link w-100 mt-2">Continue shopping</Link>
          </div>
        </div>
      </div>
    </div>
  );
}
