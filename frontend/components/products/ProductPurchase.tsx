'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { useToast } from '@/components/common/Toast';
import { useAuth } from '@/features/auth/AuthProvider';
import { useCart } from '@/features/cart/CartProvider';
import { api, errorMessage } from '@/lib/api/client';
import { formatPrice, formatQty, perUnit } from '@/lib/utils/format';
import type { PriceTier, Product } from '@/types';
import { QuantityStepper } from './QuantityStepper';

/** Price, weight/quantity selection and add-to-cart for the product page. */
export function ProductPurchase({ product: initial }: { product: Product }) {
  const { user } = useAuth();
  const { add } = useCart();
  const toast = useToast();
  const [product, setProduct] = useState(initial);
  const wholesale = user?.channel === 'wholesale';

  // Wholesale tier prices are only returned to approved buyers, so refetch with the session.
  useEffect(() => {
    if (user) api.get<{ data: Product }>(`/products/${initial.slug}`).then((r) => setProduct(r.data)).catch(() => undefined);
  }, [user, initial.slug]);

  const tiers: PriceTier[] = product.wholesale.tiers;
  const min = wholesale ? product.wholesale.minQuantity ?? product.minOrderQty : product.minOrderQty;
  const max = wholesale ? null : product.maxOrderQty;
  const [qty, setQty] = useState(min);
  const [busy, setBusy] = useState(false);
  useEffect(() => setQty(min), [min]);

  const unitPrice = useMemo(() => {
    if (!wholesale) return product.price;
    const tier = [...tiers].sort((a, b) => b.minQuantity - a.minQuantity).find((t) => qty >= t.minQuantity);
    return tier?.pricePerUnit ?? product.price;
  }, [wholesale, tiers, qty, product.price]);

  const presets = product.unit === 'kg' && !wholesale ? [0.5, 1, 2, 5].filter((w) => w >= product.minOrderQty && (!max || w <= max)) : [];
  const blocked = wholesale && !product.wholesale.eligible;
  const overStock = qty > product.stock.available;

  const onAdd = async () => {
    setBusy(true);
    try {
      await add(product, qty);
      toast(`${formatQty(qty, product.unit)} of ${product.name} added to your cart`);
    } catch (e) {
      toast(errorMessage(e), 'danger');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fb-panel-cream">
      <div className="fb-price fs-3">
        {formatPrice(unitPrice)}
        <span className="unit fs-6"> / {perUnit(product.unit, product.unitLabel)}</span>
        {!wholesale && product.compareAtPrice && product.compareAtPrice > product.price && (
          <>
            <del className="fs-6">{formatPrice(product.compareAtPrice)}</del>
            <span className="fb-flag is-sale ms-2 align-middle">Save {product.discountPercent}%</span>
          </>
        )}
      </div>
      {wholesale && <div className="small text-orchard fw-semibold mt-1">Wholesale price for {formatQty(qty, product.unit)}</div>}

      <div className="mt-2 small">
        {!product.stock.inStock ? (
          <span className="text-sale fw-semibold">Sold out — back soon</span>
        ) : product.stock.lowStock ? (
          <span className="text-sale fw-semibold">Only {formatQty(product.stock.available, product.unit)} left</span>
        ) : (
          <span className="text-success fw-semibold">In stock, ready for next-day delivery</span>
        )}
      </div>

      {blocked ? (
        <div className="alert alert-info mt-3 mb-0">
          Wholesale accounts can buy our own-orchard apples. This fruit is sold at retail only.
        </div>
      ) : (
        <>
          {presets.length > 0 && (
            <div className="mt-3">
              <div className="form-label mb-2">Choose weight</div>
              <div className="fb-weight-options" role="group" aria-label="Choose weight">
                {presets.map((w) => (
                  <button key={w} type="button" className={`btn btn-sm ${qty === w ? 'btn-primary' : 'btn-outline-primary'}`} onClick={() => setQty(w)} aria-pressed={qty === w}>
                    {formatQty(w, 'kg')}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="d-flex flex-wrap align-items-center gap-3 mt-3">
            <QuantityStepper value={qty} min={min} step={product.qtyStep} max={max} onChange={setQty} label={`Quantity in ${product.unit}`} />
            <button className="btn btn-primary btn-lg rounded-pill flex-grow-1" onClick={onAdd} disabled={busy || !product.stock.inStock || overStock}>
              {busy ? 'Adding…' : `Add to cart · ${formatPrice(unitPrice * qty)}`}
            </button>
          </div>
          {overStock && product.stock.inStock && <div className="small text-sale mt-2">That's more than we have in stock.</div>}
          <div className="small text-muted-fb mt-2">
            {wholesale
              ? `Minimum wholesale order ${formatQty(min, product.unit)}.`
              : `Sold in steps of ${formatQty(product.qtyStep, product.unit)}${max ? `, up to ${formatQty(max, product.unit)} per order` : ''}.`}
          </div>
        </>
      )}

      {product.wholesale.eligible && tiers.length > 0 && (
        <div className="mt-3">
          <div className="form-label mb-1">Wholesale prices</div>
          <table className="table table-sm mb-0 bg-transparent">
            <tbody>
              {tiers.map((t) => (
                <tr key={t.minQuantity}>
                  <td>{formatQty(t.minQuantity, product.unit)} or more</td>
                  <td className="text-end fw-semibold">{formatPrice(t.pricePerUnit)} / {product.unit}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {product.wholesale.eligible && !wholesale && (
        <p className="small text-muted-fb mt-3 mb-0">
          Buying for a shop, hotel or caterer? <Link href="/wholesale">See wholesale pricing</Link>.
        </p>
      )}
    </div>
  );
}
