import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { EmptyState } from '@/components/common/Feedback';
import { ProductGrid } from '@/components/products/ProductCard';
import { ProductFilters } from '@/components/products/ProductFilters';
import { serverGet } from '@/lib/api/server';
import type { Category, Paged, Product } from '@/types';

export const metadata: Metadata = { title: 'Shop fresh fruit' };
export const dynamic = 'force-dynamic';

type SP = Record<string, string | string[] | undefined>;
const ALLOWED = ['search', 'category', 'source', 'minPrice', 'maxPrice', 'inStock', 'featured', 'seasonal', 'onSale', 'sort', 'page'];

export default async function ProductsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const query: Record<string, string> = {};
  for (const k of ALLOWED) {
    const v = sp[k];
    if (typeof v === 'string' && v) query[k] = v;
  }

  let products: Paged<Product> | null = null;
  let categories: Category[] = [];
  let error: string | null = null;
  try {
    [products, { data: categories }] = await Promise.all([
      serverGet<Paged<Product>>('/products', { ...query, limit: 12 }),
      serverGet<{ data: Category[] }>('/categories'),
    ]);
  } catch (e) {
    error = (e as Error).message;
  }

  const cat = categories.find((c) => c.slug === query.category);
  const heading = query.search
    ? `Results for “${query.search}”`
    : cat?.name ?? (query.source === 'orchard' ? 'Apples from our orchard' : query.onSale ? 'Special offers' : query.seasonal ? 'In season now' : 'All fresh fruit');
  const pageHref = (p: number) => {
    const qs = new URLSearchParams({ ...query, page: String(p) });
    return `/products?${qs.toString()}`;
  };

  return (
    <div className="container py-4 py-lg-5">
      <nav aria-label="Breadcrumb">
        <ol className="breadcrumb small">
          <li className="breadcrumb-item">
            <Link href="/">Home</Link>
          </li>
          <li className="breadcrumb-item active" aria-current="page">
            Shop
          </li>
        </ol>
      </nav>
      <div className="row g-4">
        <aside className="col-lg-3" aria-label="Filters">
          <details className="d-lg-none fb-panel mb-2">
            <summary className="fw-semibold">Filter and sort</summary>
            <div className="mt-3">
              <Suspense>
                <ProductFilters categories={categories} />
              </Suspense>
            </div>
          </details>
          <div className="d-none d-lg-block fb-panel position-sticky" style={{ top: 90 }}>
            <Suspense>
              <ProductFilters categories={categories} />
            </Suspense>
          </div>
        </aside>
        <section className="col-lg-9" aria-labelledby="results-heading">
          <div className="d-flex flex-wrap justify-content-between align-items-end gap-2 mb-3">
            <div>
              <h1 id="results-heading" className="h2 mb-1">
                {heading}
              </h1>
              {cat?.description && <p className="text-muted-fb mb-0">{cat.description}</p>}
            </div>
            {products && <span className="text-muted-fb small">{products.meta.total} products</span>}
          </div>

          {error && <div className="alert alert-danger">{error}</div>}
          {products && products.data.length === 0 && (
            <EmptyState title="Nothing matches those filters" action={{ href: '/products', label: 'Clear filters' }}>
              Try a different search or remove a filter.
            </EmptyState>
          )}
          {products && products.data.length > 0 && <ProductGrid products={products.data} />}

          {products && products.meta.totalPages > 1 && (
            <nav aria-label="Pagination" className="mt-4">
              <ul className="pagination justify-content-center flex-wrap">
                {Array.from({ length: products.meta.totalPages }, (_, i) => i + 1).map((p) => (
                  <li key={p} className={`page-item ${p === products!.meta.page ? 'active' : ''}`}>
                    <Link className="page-link" href={pageHref(p)} aria-current={p === products!.meta.page ? 'page' : undefined}>
                      {p}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          )}
        </section>
      </div>
    </div>
  );
}
