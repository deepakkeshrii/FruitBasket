'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { AddressFields, addressPayload, emptyAddress, type AddressForm } from '@/components/account/AddressFields';
import { EmptyState, ErrorAlert, Field, Loading } from '@/components/common/Feedback';
import { Icon } from '@/components/common/Icon';
import { useAuth } from '@/features/auth/AuthProvider';
import { useCart } from '@/features/cart/CartProvider';
import { useApi } from '@/hooks/useApi';
import { api, ApiError, errorMessage } from '@/lib/api/client';
import { formatPrice, formatQty, newIdempotencyKey } from '@/lib/utils/format';
import type { Address, OrderDetail } from '@/types';

export default function CheckoutPage() {
  const { user, loading: authLoading } = useAuth();
  const { cart, loading: cartLoading, refresh: refreshCart } = useCart();
  const router = useRouter();
  const addresses = useApi<{ data: Address[] }>(user ? '/account/addresses' : null);

  const [contact, setContact] = useState({ fullName: '', email: '', phone: '' });
  const [addressId, setAddressId] = useState<number | 'new' | null>(null);
  const [newAddress, setNewAddress] = useState<AddressForm>(emptyAddress());
  const [saveAddress, setSaveAddress] = useState(true);
  const [instructions, setInstructions] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  // One key per checkout attempt: a double click or a retry after a network drop cannot create two orders.
  const [idemKey, setIdemKey] = useState(newIdempotencyKey);

  useEffect(() => {
    if (!authLoading && !user) router.replace('/login?next=/checkout');
  }, [authLoading, user, router]);

  useEffect(() => {
    if (!user) return;
    setContact((c) => (c.fullName ? c : { fullName: user.fullName, email: user.email, phone: user.phone ?? '' }));
    setNewAddress((a) => (a.fullName ? a : emptyAddress(user.fullName, user.phone ?? '')));
  }, [user]);

  useEffect(() => {
    const list = addresses.data?.data;
    if (!list || addressId !== null) return;
    setAddressId(list.find((a) => a.isDefault)?.id ?? list[0]?.id ?? 'new');
  }, [addresses.data, addressId]);

  if (authLoading || !user || (cartLoading && !cart) || addresses.loading) {
    return <div className="container py-5"><Loading label="Preparing checkout…" /></div>;
  }
  if (!cart) return <div className="container py-5"><ErrorAlert message="We couldn't load your cart." onRetry={refreshCart} /></div>;
  if (!cart.items.length) {
    return (
      <div className="container py-5">
        <EmptyState title="Nothing to check out yet" action={{ href: '/products', label: 'Browse fruit' }}>Add some fruit to your cart first.</EmptyState>
      </div>
    );
  }

  const saved = addresses.data?.data ?? [];

  async function placeOrder(e: FormEvent) {
    e.preventDefault();
    setPlacing(true);
    setError(null);
    setErrors({});
    const body = {
      contact: { ...contact, email: contact.email.trim() },
      ...(addressId === 'new' || addressId === null
        ? { address: { ...addressPayload(newAddress), saveToAddressBook: saveAddress } }
        : { addressId }),
      deliveryInstructions: instructions.trim() || null,
      paymentMethod: 'cod',
    };
    try {
      const res = await api.post<{ data: OrderDetail; duplicate: boolean }>('/orders', body, { 'Idempotency-Key': idemKey });
      router.replace(`/orders/${res.data.id}?placed=1`);
      void refreshCart();
    } catch (err) {
      if (err instanceof ApiError) {
        setErrors(err.fieldErrors);
        // Stock or price changed: refresh the cart so the summary shows the real state, and allow a fresh attempt.
        if (err.status === 409 || err.status === 422) {
          await refreshCart();
          setIdemKey(newIdempotencyKey());
        }
      }
      setError(errorMessage(err));
      setPlacing(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  const cls = (k: string) => `form-control ${errors[k] ? 'is-invalid' : ''}`;
  return (
    <div className="container py-4 py-lg-5">
      <h1 className="h2 mb-4">Checkout</h1>
      {error && (
        <div className="alert alert-danger" role="alert">
          {error} {!cart.canCheckout && <Link href="/cart">Review your cart</Link>}
        </div>
      )}
      <form onSubmit={placeOrder} noValidate>
        <div className="row g-4">
          <div className="col-lg-7">
            <section className="fb-panel mb-4" aria-labelledby="contact-h">
              <h2 id="contact-h" className="h5 mb-3">Contact details</h2>
              <div className="row">
                <div className="col-12">
                  <Field label="Full name" htmlFor="c-name" error={errors['contact.fullName']}>
                    <input id="c-name" className={cls('contact.fullName')} value={contact.fullName} onChange={(e) => setContact({ ...contact, fullName: e.target.value })} autoComplete="name" required />
                  </Field>
                </div>
                <div className="col-sm-6">
                  <Field label="Email" htmlFor="c-email" error={errors['contact.email']} hint="We send your order confirmation here">
                    <input id="c-email" type="email" className={cls('contact.email')} value={contact.email} onChange={(e) => setContact({ ...contact, email: e.target.value })} autoComplete="email" required />
                  </Field>
                </div>
                <div className="col-sm-6">
                  <Field label="Phone" htmlFor="c-phone" error={errors['contact.phone']} hint="The delivery rider calls this number">
                    <input id="c-phone" className={cls('contact.phone')} value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} autoComplete="tel" inputMode="tel" required />
                  </Field>
                </div>
              </div>
            </section>

            <section className="fb-panel mb-4" aria-labelledby="addr-h">
              <h2 id="addr-h" className="h5 mb-3">Delivery address</h2>
              {addresses.error && <ErrorAlert message="We couldn't load your saved addresses." onRetry={addresses.reload} />}
              {errors.addressId && <div className="text-danger small mb-2">{errors.addressId}</div>}
              <div className="d-grid gap-2 mb-3" role="radiogroup" aria-label="Delivery address">
                {saved.map((a) => (
                  <label key={a.id} className={`border rounded-3 p-3 d-flex gap-3 ${addressId === a.id ? 'border-success bg-light' : ''}`} style={{ cursor: 'pointer' }}>
                    <input type="radio" className="form-check-input mt-1" name="address" checked={addressId === a.id} onChange={() => setAddressId(a.id)} />
                    <span>
                      <strong>{a.label}</strong>{a.isDefault && <span className="small text-muted-fb"> (default)</span>}
                      <br />
                      {a.fullName}, {a.phone}
                      <br />
                      <span className="small">
                        {[a.line1, a.line2, a.landmark].filter(Boolean).join(', ')}, {a.city}, {a.state} {a.pincode}
                      </span>
                    </span>
                  </label>
                ))}
                <label className={`border rounded-3 p-3 d-flex gap-3 ${addressId === 'new' ? 'border-success bg-light' : ''}`} style={{ cursor: 'pointer' }}>
                  <input type="radio" className="form-check-input mt-1" name="address" checked={addressId === 'new'} onChange={() => setAddressId('new')} />
                  <span><strong>Deliver to a new address</strong></span>
                </label>
              </div>
              {addressId === 'new' && (
                <>
                  <AddressFields value={newAddress} onChange={setNewAddress} errors={errors} prefix="address." idPrefix="new" />
                  <div className="form-check">
                    <input id="save-addr" type="checkbox" className="form-check-input" checked={saveAddress} onChange={(e) => setSaveAddress(e.target.checked)} />
                    <label htmlFor="save-addr" className="form-check-label">Save this address for next time</label>
                  </div>
                </>
              )}
              <Field label="Delivery instructions (optional)" htmlFor="instr" error={errors.deliveryInstructions} className="mt-3 mb-0">
                <textarea id="instr" className={cls('deliveryInstructions')} rows={2} maxLength={500} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Gate code, best time to call, leave with security…" />
              </Field>
            </section>

            <section className="fb-panel" aria-labelledby="pay-h">
              <h2 id="pay-h" className="h5 mb-3">Payment</h2>
              <label className="border border-success bg-light rounded-3 p-3 d-flex gap-3 mb-0">
                <input type="radio" className="form-check-input mt-1" checked readOnly name="payment" />
                <span>
                  <strong className="d-inline-flex align-items-center gap-2"><Icon name="cash" size={18} /> Cash on delivery</strong>
                  <br />
                  <span className="small text-muted-fb">Pay {formatPrice(cart.grandTotal)} in cash to the delivery rider. Please keep change handy.</span>
                </span>
              </label>
            </section>
          </div>

          <div className="col-lg-5">
            <aside className="fb-panel position-sticky" style={{ top: '6rem' }} aria-labelledby="sum-h">
              <h2 id="sum-h" className="h5 mb-3">Your order</h2>
              <ul className="list-unstyled mb-3">
                {cart.items.map((i) => (
                  <li key={i.id} className="d-flex justify-content-between gap-2 py-1">
                    <span className={i.isPurchasable ? '' : 'text-danger'}>
                      {i.name} <span className="text-muted-fb small">× {formatQty(i.quantity, i.unit)}</span>
                      {i.issues.map((m) => <span key={m} className="d-block small">{m}</span>)}
                    </span>
                    <span className="text-nowrap">{formatPrice(i.lineTotal)}</span>
                  </li>
                ))}
              </ul>
              <div className="fb-summary-row"><span>Subtotal</span><span>{formatPrice(cart.subtotal)}</span></div>
              {cart.discountTotal > 0 && <div className="fb-summary-row text-success"><span>Savings</span><span>−{formatPrice(cart.discountTotal)}</span></div>}
              <div className="fb-summary-row"><span>Delivery</span><span>{cart.deliveryFee ? formatPrice(cart.deliveryFee) : 'Free'}</span></div>
              <div className="fb-summary-row total"><span>Pay on delivery</span><span>{formatPrice(cart.grandTotal)}</span></div>
              {cart.messages.map((m) => <p key={m} className="small text-muted-fb mt-2 mb-0">{m}</p>)}
              <button type="submit" className="btn btn-primary btn-lg w-100 mt-3" disabled={placing || !cart.canCheckout}>
                {placing ? 'Placing your order…' : 'Place order'}
              </button>
              {!cart.canCheckout && <p className="small text-danger mt-2 mb-0">Review your <Link href="/cart">cart</Link> to continue.</p>}
            </aside>
          </div>
        </div>
      </form>
    </div>
  );
}
