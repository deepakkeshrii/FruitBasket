import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Icon } from '@/components/common/Icon';
import { RatingSummary } from '@/components/common/RatingStars';
import { ProductGrid } from '@/components/products/ProductCard';
import { ProductGallery } from '@/components/products/ProductGallery';
import { ProductPurchase } from '@/components/products/ProductPurchase';
import { ProductReviews } from '@/components/products/ProductReviews';
import { serverGet, ServerApiError } from '@/lib/api/server';
import type { Product, ReviewSummary } from '@/types';

export const dynamic = 'force-dynamic';

async function load(slug: string) {
  try {
    return (await serverGet<{ data: Product }>(`/products/${encodeURIComponent(slug)}`)).data;
  } catch (e) {
    if (e instanceof ServerApiError && (e.status === 404 || e.status === 400)) return null;
    throw e;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const product = await load((await params).slug).catch(() => null);
  return product ? { title: product.name, description: product.shortDescription ?? undefined } : { title: 'Product not found' };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const product = await load(slug);
  if (!product) notFound();
  const reviewSummary = await serverGet<{ summary: ReviewSummary }>(`/products/${product.slug}/reviews`, { limit: 1 })
    .then((r) => r.summary)
    .catch((): ReviewSummary => ({ average: product.rating.average, count: product.rating.count, distribution: {} }));
  const related = await serverGet<{ data: Product[] }>(`/products/${product.slug}/related`).then((r) => r.data).catch(() => []);

  const structured = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: product.shortDescription ?? undefined,
    sku: product.sku,
    image: product.primaryImage ?? undefined,
    offers: { '@type': 'Offer', priceCurrency: 'INR', price: product.price, availability: product.stock.inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock' },
    ...(product.rating.count > 0 ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: product.rating.average, reviewCount: product.rating.count } } : {}),
  };

  return (
    <div className="container py-4 py-lg-5">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structured).replace(/</g, '\\u003c') }} />
      <nav aria-label="Breadcrumb">
        <ol className="breadcrumb small">
          <li className="breadcrumb-item"><Link href="/">Home</Link></li>
          <li className="breadcrumb-item"><Link href={`/products?category=${product.category.slug}`}>{product.category.name}</Link></li>
          <li className="breadcrumb-item active" aria-current="page">{product.name}</li>
        </ol>
      </nav>

      <div className="row g-4 g-lg-5">
        <div className="col-md-6">
          <ProductGallery images={product.images} name={product.name} />
        </div>
        <div className="col-md-6">
          <span className="fb-source">
            <Icon name={product.sourceType === 'orchard' ? 'leaf' : 'map'} size={16} />
            {product.sourceType === 'orchard' ? 'Grown in our own orchard' : `Sourced from ${product.origin ?? 'trusted growers'}`}
          </span>
          <h1 className="mt-2 mb-2">{product.name}</h1>
          {product.rating.count > 0 && (
            <div className="mb-2">
              <RatingSummary average={product.rating.average} count={product.rating.count} href="#reviews" size={18} />
            </div>
          )}
          {product.shortDescription && <p className="lead text-muted-fb">{product.shortDescription}</p>}

          <ProductPurchase product={product} />

          <dl className="fb-facts mt-4">
            <div><dt>Origin</dt><dd>{product.origin ?? '—'}</dd></div>
            <div><dt>Grade</dt><dd>{product.grade ?? '—'}</dd></div>
            <div><dt>Sold by</dt><dd className="text-capitalize">{product.unitLabel ?? product.unit}</dd></div>
            {product.qualityNotes && <div><dt>Quality</dt><dd>{product.qualityNotes}</dd></div>}
          </dl>
        </div>
      </div>

      {product.description && (
        <section className="mt-5" aria-labelledby="about-heading" style={{ maxWidth: '72ch' }}>
          <h2 id="about-heading" className="h3">About this fruit</h2>
          {product.description.split('\n').filter(Boolean).map((p, i) => (
            <p key={i}>{p}</p>
          ))}
        </section>
      )}

      <ProductReviews slug={product.slug} productName={product.name} initialSummary={reviewSummary} />

      {related.length > 0 && (
        <section className="mt-5" aria-labelledby="related-heading">
          <h2 id="related-heading" className="h3 mb-3">You might also like</h2>
          <ProductGrid products={related} />
        </section>
      )}
    </div>
  );
}
