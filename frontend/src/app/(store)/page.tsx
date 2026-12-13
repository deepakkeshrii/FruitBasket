import Link from 'next/link';
import { Icon } from '@/components/common/Icon';
import { NewsletterForm } from '@/components/common/NewsletterForm';
import { HarvestTag, OrchardIllustration } from '@/components/products/HarvestTag';
import { ProductGrid } from '@/components/products/ProductCard';
import { serverGet } from '@/lib/api/server';
import { formatNumber } from '@/lib/utils/format';
import type { HomeData, Product } from '@/types';

export const dynamic = 'force-dynamic';

function Section({ title, intro, href, products, tone }: { title: string; intro?: string; href: string; products: Product[]; tone?: 'cream' }) {
  if (!products.length) return null;
  return (
    <section className={`fb-section ${tone === 'cream' ? 'bg-cream' : ''}`} aria-labelledby={`h-${href}`}>
      <div className="container">
        <div className="fb-section-head">
          <div>
            <h2 id={`h-${href}`}>{title}</h2>
            {intro && <p>{intro}</p>}
          </div>
          <Link href={href} className="btn btn-outline-primary rounded-pill flex-shrink-0">
            See all
          </Link>
        </div>
        <ProductGrid products={products} />
      </div>
    </section>
  );
}

export default async function HomePage() {
  let data: HomeData;
  try {
    data = await serverGet<HomeData>('/home');
  } catch (e) {
    return (
      <div className="container py-5">
        <div className="alert alert-warning">
          <strong>The shop is waking up.</strong> {(e as Error).message}
        </div>
      </div>
    );
  }
  const harvest = data.latestHarvests[0];

  return (
    <>
      <section className="fb-hero">
        <div className="container">
          <div className="row align-items-center g-5">
            <div className="col-lg-6">
              <h1>Apples from our own orchard, at your door tomorrow.</h1>
              <p className="lead mt-3">
                We grow apples on the terraced slopes of Kotkhai and bring in the best seasonal fruit from growers across India. Order today,
                pay in cash when it arrives.
              </p>
              <form action="/products" className="fb-search mt-4" role="search" style={{ maxWidth: 460 }}>
                <Icon name="search" size={18} />
                <label htmlFor="hero-search" className="visually-hidden">
                  Search fruit
                </label>
                <input id="hero-search" name="search" type="search" className="form-control form-control-lg" placeholder="What are you craving?" />
              </form>
              <div className="d-flex flex-wrap gap-2 mt-3">
                <Link href="/products?source=orchard" className="btn btn-primary btn-lg rounded-pill">
                  Shop orchard apples
                </Link>
                <Link href="/products" className="btn btn-outline-primary btn-lg rounded-pill">
                  Browse all fruit
                </Link>
              </div>
              <ul className="list-unstyled d-flex flex-wrap gap-4 mt-4 mb-0 text-muted-fb">
                <li>
                  <strong className="text-orchard fs-5 d-block">{formatNumber(data.stats.orchardHarvestKgThisYear)} kg</strong>
                  apples harvested this year
                </li>
                <li>
                  <strong className="text-orchard fs-5 d-block">{data.stats.activeProducts}</strong>
                  fruits in season now
                </li>
              </ul>
            </div>
            <div className="col-lg-6">
              <div className="fb-hero-art">
                <OrchardIllustration />
                {harvest && <HarvestTag harvest={harvest} />}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="fb-section pt-4" aria-labelledby="h-categories">
        <div className="container">
          <h2 id="h-categories" className="visually-hidden">
            Shop by category
          </h2>
          <div className="row row-cols-4 row-cols-md-8 g-2">
            {data.categories.map((c) => (
              <div className="col" key={c.id}>
                <Link href={`/products?category=${c.slug}`} className="fb-category">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={c.imageUrl ?? '/images/products/apple-red.svg'} alt="" />
                  <span>{c.name}</span>
                  <small>{c.productCount} items</small>
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      <Section title="Featured this week" intro="Our team's picks — at their best right now." href="/products?featured=true" products={data.featured} />
      <Section
        title="Fresh from our orchard"
        intro="Every apple here was grown, picked and graded by us. No middlemen, no cold-store months."
        href="/products?source=orchard"
        products={data.apples}
        tone="cream"
      />
      <Section title="In season" intro="Fruit that's peaking this month, sourced from the regions that grow it best." href="/products?seasonal=true" products={data.seasonal} />
      <Section title="Best sellers" href="/products?sort=popular" products={data.bestSellers.slice(0, 4)} tone="cream" />

      {data.offers.length > 0 && (
        <section className="fb-section" aria-labelledby="h-offers">
          <div className="container">
            <div className="fb-section-head">
              <div>
                <h2 id="h-offers">Special offers</h2>
                <p>Reduced prices on fruit we have plenty of. Same quality, while stocks last.</p>
              </div>
              <Link href="/products?onSale=true" className="btn btn-outline-primary rounded-pill flex-shrink-0">
                All offers
              </Link>
            </div>
            <ProductGrid products={data.offers} />
          </div>
        </section>
      )}

      <section className="fb-section bg-cream" aria-labelledby="h-why">
        <div className="container">
          <div className="row g-5 align-items-start">
            <div className="col-lg-4">
              <h2 id="h-why">Why people shop with us</h2>
              <p className="text-muted-fb mt-2">
                FruitBasket started as a family orchard selling apples at a Delhi market stall. We still run it the same way: we only sell fruit
                we would eat ourselves.
              </p>
              {data.latestHarvests.length > 1 && (
                <div className="mt-4">
                  <HarvestTag harvest={data.latestHarvests[1]} flat title="Also from the orchard" />
                </div>
              )}
            </div>
            <div className="col-lg-8">
              <div className="row g-4">
                {[
                  { icon: 'mountain' as const, title: 'Grown by us', text: 'Our apples come from our own 18-acre orchard at 2,400 m. We know which block every batch came from.' },
                  { icon: 'leaf' as const, title: 'Sourced from people we know', text: 'Mangoes from Ratnagiri, grapes from Nashik, oranges from Nagpur — bought directly from growers and co-ops.' },
                  { icon: 'cash' as const, title: 'Pay when it arrives', text: 'Cash on delivery on every order. Check your fruit first, then pay the delivery person.' },
                  { icon: 'truck' as const, title: 'Next-day delivery', text: 'Order by 8pm for delivery the next day across Delhi NCR. Free on orders over ₹499.' },
                ].map((p) => (
                  <div className="col-sm-6 fb-promise" key={p.title}>
                    <div className="icon">
                      <Icon name={p.icon} size={24} />
                    </div>
                    <h3>{p.title}</h3>
                    <p>{p.text}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="fb-section" aria-labelledby="h-quality">
        <div className="container">
          <div className="row g-4 align-items-center">
            <div className="col-lg-5">
              <h2 id="h-quality">How we check quality</h2>
              <p className="text-muted-fb mt-2">Every batch goes through the same steps before it reaches you.</p>
            </div>
            <div className="col-lg-7">
              <ol className="list-unstyled row g-3 mb-0">
                {[
                  ['Graded by size and colour', 'Apples are sorted into Premium, Grade A and Grade B at our pack house.'],
                  ['Sweetness tested', 'We record a Brix reading for every orchard batch so you know how sweet it is.'],
                  ['Ripened naturally', 'Bananas and mangoes are ripened without carbide — never forced.'],
                  ['Checked again at packing', 'Each order is hand-packed and anything bruised is set aside.'],
                ].map(([t, d], i) => (
                  <li className="col-sm-6" key={t}>
                    <div className="fb-panel h-100">
                      <span className="text-orchard fw-bold">Step {i + 1}</span>
                      <h3 className="h6 mt-1 mb-1">{t}</h3>
                      <p className="text-muted-fb small mb-0">{d}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      {data.testimonials.length > 0 && (
        <section className="fb-section bg-mist" aria-labelledby="h-reviews">
          <div className="container">
            <h2 id="h-reviews" className="mb-4">
              What our customers say
            </h2>
            <div className="row g-3">
              {data.testimonials.map((t) => (
                <div className="col-md-6 col-lg-4" key={t.id}>
                  <figure className="fb-quote m-0">
                    <div className="stars" aria-label={`${t.rating} out of 5 stars`}>
                      {'★'.repeat(t.rating)}
                      {'☆'.repeat(5 - t.rating)}
                    </div>
                    <blockquote>{t.message}</blockquote>
                    <figcaption>
                      {t.customerName}
                      <span> · Verified buyer{t.productName ? ` of ${t.productName}` : ''}</span>
                    </figcaption>
                  </figure>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="fb-section" aria-labelledby="h-news">
        <div className="container">
          <div className="fb-newsletter">
            <div className="row g-3 align-items-center">
              <div className="col-lg-5">
                <h2 id="h-news" className="h3 mb-1">
                  Know when the new harvest lands
                </h2>
                <p className="mb-0">One short email when a new batch is picked or a seasonal fruit arrives. No spam.</p>
              </div>
              <div className="col-lg-7">
                <NewsletterForm />
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
