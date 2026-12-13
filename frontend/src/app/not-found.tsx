import Link from 'next/link';
import { SiteFooter } from '@/components/layout/SiteFooter';
import { SiteHeader } from '@/components/layout/SiteHeader';

export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="main" className="container py-5 text-center" style={{ minHeight: '50vh' }}>
        <h1 className="display-6 mt-4">We couldn&apos;t find that page</h1>
        <p className="lead text-muted-fb">The link may be old, or the product is no longer sold.</p>
        <div className="d-flex justify-content-center flex-wrap gap-2 mt-4">
          <Link href="/products" className="btn btn-primary">Browse fruit</Link>
          <Link href="/" className="btn btn-outline-primary">Go to the homepage</Link>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
