'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { SORT_OPTIONS } from '@/lib/constants';
import type { Category } from '@/types';

/** Filters are kept in the URL so results are shareable and the server renders the list. */
export function ProductFilters({ categories }: { categories: Category[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [minPrice, setMinPrice] = useState(params.get('minPrice') ?? '');
  const [maxPrice, setMaxPrice] = useState(params.get('maxPrice') ?? '');

  const set = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(changes)) {
      if (v === null || v === '') next.delete(k);
      else next.set(k, v);
    }
    next.delete('page');
    router.push(`${pathname}?${next.toString()}`, { scroll: false });
  };

  const applyPrice = (e: FormEvent) => {
    e.preventDefault();
    set({ minPrice, maxPrice });
  };

  const active = params.get('category') ?? '';
  const source = params.get('source') ?? '';

  return (
    <div className="d-flex flex-column gap-4">
      <div>
        <label htmlFor="sort" className="form-label">
          Sort by
        </label>
        <select id="sort" className="form-select" value={params.get('sort') ?? 'relevance'} onChange={(e) => set({ sort: e.target.value })}>
          {SORT_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      <fieldset>
        <legend className="form-label fs-6">Category</legend>
        <div className="d-flex flex-wrap flex-lg-column gap-1">
          <button type="button" className={`btn btn-sm text-start ${!active ? 'btn-primary' : 'btn-light'}`} onClick={() => set({ category: null })}>
            All fruit
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`btn btn-sm text-start ${active === c.slug ? 'btn-primary' : 'btn-light'}`}
              onClick={() => set({ category: c.slug })}
              aria-pressed={active === c.slug}
            >
              {c.name} <span className="opacity-75">({c.productCount})</span>
            </button>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="form-label fs-6">Where it comes from</legend>
        {[
          ['', 'Everything'],
          ['orchard', 'Our own orchard'],
          ['procured', 'Partner growers'],
        ].map(([v, label]) => (
          <div className="form-check" key={v}>
            <input className="form-check-input" type="radio" name="source" id={`src-${v || 'all'}`} checked={source === v} onChange={() => set({ source: v || null })} />
            <label className="form-check-label" htmlFor={`src-${v || 'all'}`}>
              {label}
            </label>
          </div>
        ))}
      </fieldset>

      <form onSubmit={applyPrice}>
        <fieldset>
          <legend className="form-label fs-6">Price (₹)</legend>
          <div className="d-flex gap-2 align-items-center">
            <input aria-label="Minimum price" className="form-control" inputMode="numeric" placeholder="Min" value={minPrice} onChange={(e) => setMinPrice(e.target.value.replace(/\D/g, ''))} />
            <span>–</span>
            <input aria-label="Maximum price" className="form-control" inputMode="numeric" placeholder="Max" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value.replace(/\D/g, ''))} />
          </div>
          <button className="btn btn-outline-primary btn-sm mt-2">Apply price</button>
        </fieldset>
      </form>

      <fieldset>
        <legend className="form-label fs-6">Show only</legend>
        {[
          ['inStock', 'In stock'],
          ['onSale', 'On offer'],
          ['seasonal', 'In season'],
        ].map(([key, label]) => (
          <div className="form-check form-switch" key={key}>
            <input
              className="form-check-input"
              type="checkbox"
              role="switch"
              id={`f-${key}`}
              checked={params.get(key) === 'true'}
              onChange={(e) => set({ [key]: e.target.checked ? 'true' : null })}
            />
            <label className="form-check-label" htmlFor={`f-${key}`}>
              {label}
            </label>
          </div>
        ))}
      </fieldset>

      <button type="button" className="btn btn-link text-start p-0" onClick={() => router.push(pathname)}>
        Clear all filters
      </button>
    </div>
  );
}
