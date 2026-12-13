import type { Metadata } from 'next';
import Link from 'next/link';
import { ProductGrid } from '@/components/products/ProductCard';
import { serverGet } from '@/lib/api/server';
import { formatPrice } from '@/lib/utils/format';
import type { Paged, Product } from '@/types';

export const metadata: Metadata = {
  title: 'Wholesale orchard apples',
  description: 'Bulk apples straight from our own orchard for shops, hotels, caterers and distributors, with tiered pricing.',
};
export const dynamic = 'force-dynamic';

export default async function WholesalePage() {
  let products: Product[] = [];
  try {
    // Only orchard products carry wholesale tiers; the API decides eligibility.
    const res = await serverGet<Paged<Product>>('/products', { wholesale: true, limit: 24, sort: 'popular' });
    products = res.data;
  } catch {
    products = [];
  }

  return (
    <>
      <section className="fb-section bg-white border-bottom">
        <div className="container">
          <div className="row align-items-center g-4">
            <div className="col-lg-7">
              <h1 className="display-6 mb-3">Wholesale apples from our own orchard</h1>
              <p className="lead mb-4">
                Shops, hotels, caterers and distributors can buy our orchard apples by the crate at tiered prices. Every lot comes
                from a recorded harvest batch, so you know when it was picked and how it was graded.
              </p>
              <div className="d-flex flex-wrap gap-2">
                <Link href="/register/wholesale" className="btn btn-primary btn-lg">Apply for an account</Link>
                <Link href="/login" className="btn btn-outline-primary btn-lg">Log in</Link>
              </div>
            </div>
            <div className="col-lg-5">
              <div className="fb-panel fb-panel-cream">
                <h2 className="h5">How it works</h2>
                <ol className="mb-0 ps-3">
                  <li className="mb-2">Apply with your business details. GSTIN is optional.</li>
                  <li className="mb-2">We review your application, usually within one working day.</li>
                  <li className="mb-2">Once approved, you see wholesale prices on orchard apples when logged in.</li>
                  <li>Order at or above the minimum quantity and pay cash on delivery.</li>
                </ol>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="fb-section">
        <div className="container">
          <div className="fb-section-head">
            <div>
              <h2>Apples available for wholesale</h2>
              <p>Prices per unit drop as your order quantity grows. Retail prices shown for reference.</p>
            </div>
          </div>
          {products.length ? (
            <>
              <div className="table-responsive fb-table mb-4">
                <table className="table align-middle mb-0">
                  <thead>
                    <tr>
                      <th scope="col">Variety</th>
                      <th scope="col">Retail</th>
                      <th scope="col">Minimum order</th>
                      <th scope="col">Wholesale tiers</th>
                    </tr>
                  </thead>
                  <tbody>
                    {products.map((p) => (
                      <tr key={p.id}>
                        <td><Link href={`/products/${p.slug}`}>{p.name}</Link>{p.grade ? <span className="text-muted-fb small"> · {p.grade}</span> : null}</td>
                        <td>{formatPrice(p.price)} / {p.unit}</td>
                        <td>{p.wholesale.minQuantity ? `${p.wholesale.minQuantity} ${p.unit}` : '—'}</td>
                        <td>
                          {p.wholesale.tiers.length
                            ? p.wholesale.tiers.map((t) => `${t.minQuantity}+ ${p.unit}: ${formatPrice(t.pricePerUnit)}`).join(', ')
                            : 'Shown after approval'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ProductGrid products={products} />
            </>
          ) : (
            <p className="text-muted-fb">Wholesale stock will be listed here after the next harvest is recorded.</p>
          )}
          <p className="small text-muted-fb mt-4 mb-0">
            Fruit we buy in from other growers, such as citrus, bananas and exotics, is sold at retail only.
          </p>
        </div>
      </section>
    </>
  );
}
