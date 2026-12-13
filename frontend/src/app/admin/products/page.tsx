'use client';

import Link from 'next/link';
import { useState } from 'react';
import { AdminPageHead, Can } from '@/components/admin/AdminShell';
import { EmptyState, ErrorAlert, Loading, Pagination, StatusBadge } from '@/components/common/Feedback';
import { Icon } from '@/components/common/Icon';
import { useApi, useDebounced } from '@/hooks/useApi';
import { formatPrice, formatQty } from '@/lib/utils/format';
import type { Category, Paged, Product } from '@/types';

export default function AdminProductsPage() {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [source, setSource] = useState('');
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const q = useDebounced(search.trim(), 300);

  const cats = useApi<{ data: Category[] }>('/categories', { includeInactive: true });
  const { data, error, loading, reload } = useApi<Paged<Product>>('/admin/products', {
    search: q,
    category,
    source,
    status,
    page,
    limit: 20,
    sort: 'name_asc',
  });

  const reset = (fn: () => void) => {
    fn();
    setPage(1);
  };
  const filtered = !!(q || category || source || status !== 'all');

  return (
    <>
      <AdminPageHead
        title="Products"
        description="Everything sold in the shop, from orchard apples to procured fruit."
        actions={
          <Can any={['products.manage']}>
            <Link href="/admin/products/new" className="btn btn-primary">
              <Icon name="plus" size={18} /> Add product
            </Link>
          </Can>
        }
      />

      <div className="fb-filters" role="search">
        <input
          type="search"
          className="form-control"
          placeholder="Search name, SKU or origin"
          aria-label="Search products"
          value={search}
          onChange={(e) => reset(() => setSearch(e.target.value))}
        />
        <select className="form-select w-auto" aria-label="Category" value={category} onChange={(e) => reset(() => setCategory(e.target.value))}>
          <option value="">All categories</option>
          {cats.data?.data.map((c) => (
            <option key={c.id} value={c.slug}>
              {c.name}
            </option>
          ))}
        </select>
        <select className="form-select w-auto" aria-label="Source" value={source} onChange={(e) => reset(() => setSource(e.target.value))}>
          <option value="">All sources</option>
          <option value="orchard">Own orchard</option>
          <option value="procured">Procured</option>
        </select>
        <select className="form-select w-auto" aria-label="Status" value={status} onChange={(e) => reset(() => setStatus(e.target.value))}>
          <option value="all">Active and inactive</option>
          <option value="active">Active only</option>
          <option value="inactive">Inactive only</option>
        </select>
      </div>

      {error ? (
        <ErrorAlert message={error} onRetry={reload} />
      ) : loading && !data ? (
        <Loading label="Loading products…" />
      ) : !data || data.data.length === 0 ? (
        <EmptyState title={filtered ? 'No products match these filters' : 'No products yet'} action={filtered ? undefined : { href: '/admin/products/new', label: 'Add product' }}>
          {filtered ? 'Try a different search or clear the filters.' : 'Add your first product to start selling.'}
        </EmptyState>
      ) : (
        <>
          <p className="small text-muted-fb mb-2">
            {data.meta.total} {data.meta.total === 1 ? 'product' : 'products'}
            {loading && ' · Updating…'}
          </p>
          <div className="table-responsive fb-table">
            <table className="table table-hover align-middle">
              <thead>
                <tr>
                  <th scope="col">Product</th>
                  <th scope="col">Category</th>
                  <th scope="col">Source</th>
                  <th scope="col" className="num">Price</th>
                  <th scope="col" className="num">Stock</th>
                  <th scope="col">Status</th>
                  <th scope="col"><span className="visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {data.data.map((p) => (
                  <tr key={p.id}>
                    <td>
                      <div className="d-flex align-items-center gap-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={p.primaryImage ?? '/images/products/apple-red.svg'} alt="" className="fb-thumb" width={44} height={44} />
                        <div>
                          <Link href={`/admin/products/${p.id}`} className="fw-semibold text-decoration-none">
                            {p.name}
                          </Link>
                          <div className="small text-muted-fb">{p.sku}</div>
                        </div>
                      </div>
                    </td>
                    <td>{p.category.name}</td>
                    <td>{p.sourceType === 'orchard' ? 'Orchard' : 'Procured'}</td>
                    <td className="num">
                      {formatPrice(p.price)}
                      {p.compareAtPrice ? <div className="small text-muted-fb text-decoration-line-through">{formatPrice(p.compareAtPrice)}</div> : null}
                    </td>
                    <td className="num">
                      <span className={p.stock.lowStock || !p.stock.inStock ? 'text-danger fw-semibold' : ''}>{formatQty(p.stock.available, p.unit)}</span>
                      {!p.stock.inStock ? <div className="small text-danger">Out of stock</div> : p.stock.lowStock ? <div className="small text-danger">Low stock</div> : null}
                    </td>
                    <td>
                      <div className="d-flex flex-wrap gap-1">
                        <StatusBadge status={p.isActive ? 'active' : 'inactive'} />
                        {p.isFeatured && <span className="badge text-bg-light border">Featured</span>}
                        {p.isSeasonal && <span className="badge text-bg-light border">Seasonal</span>}
                      </div>
                    </td>
                    <td className="text-end">
                      <Link href={`/admin/products/${p.id}`} className="btn btn-sm btn-outline-secondary">
                        <Icon name="edit" size={16} /> Edit
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.meta.page} totalPages={data.meta.totalPages} onPage={setPage} />
        </>
      )}
    </>
  );
}
