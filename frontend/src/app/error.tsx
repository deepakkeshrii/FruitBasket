'use client';

import Link from 'next/link';
import { useEffect } from 'react';

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main id="main" className="container py-5 text-center" style={{ minHeight: '50vh' }}>
      <h1 className="h2 mt-4">Something went wrong</h1>
      <p className="text-muted-fb">
        We couldn&apos;t load this page. If the problem continues, check that the FruitBasket API is running.
      </p>
      <div className="d-flex justify-content-center flex-wrap gap-2 mt-3">
        <button type="button" className="btn btn-primary" onClick={reset}>Try again</button>
        <Link href="/" className="btn btn-outline-primary">Go to the homepage</Link>
      </div>
    </main>
  );
}
