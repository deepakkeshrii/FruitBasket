'use client';

import { RatingSummary } from '@/components/common/RatingStars';
import Link from 'next/link';
import { useState } from 'react';
import { Icon } from '@/components/common/Icon';
import { useToast } from '@/components/common/Toast';
import { useAuth } from '@/features/auth/AuthProvider';
import { useCart } from '@/features/cart/CartProvider';
import { errorMessage } from '@/lib/api/client';
import { formatPrice, perUnit } from '@/lib/utils/format';
import type { Product } from '@/types';

export function ProductCard({ product }: { product: Product }) {
  const { add } = useCart();
  const { user } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const wholesaleBuyer = user?.channel === 'wholesale';
  const wholesaleBlocked = wholesaleBuyer && !product.wholesale.eligible;
  const startQty = wholesaleBuyer ? product.wholesale.minQuantity ?? product.minOrderQty : product.minOrderQty;

  const onAdd = async () => {
    setBusy(true);
    try {
      await add(product, startQty);
      toast(`${product.name} added to your cart`);
    } catch (e) {
      toast(errorMessage(e), 'danger');
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="fb-product-card">
      {!product.stock.inStock ? (
        <span className="fb-flag is-out">Sold out</span>
      ) : product.discountPercent > 0 ? (
        <span className="fb-flag is-sale">{product.discountPercent}% off</span>
      ) : product.sourceType === 'orchard' ? (
        <span className="fb-flag is-orchard">
          <Icon name="leaf" size={13} /> Our orchard
        </span>
      ) : null}

      <div className="card-media">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={product.primaryImage ?? '/images/products/apple-red.svg'} alt="" loading="lazy" width={600} height={600} />
      </div>
      <div className="card-body">
        <Link href={`/products/${product.slug}`} className="card-name">
          {product.name}
        </Link>
        {product.rating.count > 0 && <RatingSummary average={product.rating.average} count={product.rating.count} size={13} />}
        <span className="card-origin">
          {product.sourceType === 'orchard' ? 'Grown by us in Kotkhai' : product.origin}
          {product.stock.lowStock && product.stock.inStock && <span className="text-sale"> · Only a few left</span>}
        </span>
        <div className="card-foot">
          <div className="fb-price">
            {formatPrice(product.price)}
            <span className="unit"> / {perUnit(product.unit, product.unitLabel)}</span>
            {product.compareAtPrice && product.compareAtPrice > product.price && <del>{formatPrice(product.compareAtPrice)}</del>}
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm rounded-pill px-3"
            onClick={onAdd}
            disabled={busy || !product.stock.inStock || wholesaleBlocked}
            title={wholesaleBlocked ? 'Retail only' : undefined}
            aria-label={`Add ${product.name} to cart`}
          >
            {busy ? 'Adding…' : wholesaleBlocked ? 'Retail only' : 'Add'}
          </button>
        </div>
      </div>
    </article>
  );
}

export function ProductGrid({ products }: { products: Product[] }) {
  return (
    <div className="row g-3 g-md-4 row-cols-2 row-cols-md-3 row-cols-xl-4">
      {products.map((p) => (
        <div className="col" key={p.id}>
          <ProductCard product={p} />
        </div>
      ))}
    </div>
  );
}
