import Link from 'next/link';
import { Logo } from '@/components/common/Icon';
import { SITE } from '@/lib/constants';

export function SiteFooter() {
  return (
    <footer className="fb-footer">
      <div className="container">
        <div className="row g-4">
          <div className="col-lg-4">
            <div className="d-flex align-items-center gap-2 mb-2">
              <Logo />
              <span className="fs-4 fw-bold text-white" style={{ fontFamily: 'var(--font-display)' }}>
                FruitBasket
              </span>
            </div>
            <p className="mb-2" style={{ maxWidth: '40ch' }}>
              Apples from our family orchard in Kotkhai, Himachal Pradesh, and seasonal fruit from growers we know by name.
            </p>
            <p className="mb-0">
              {SITE.phone} · {SITE.email}
            </p>
          </div>
          <div className="col-6 col-lg-2">
            <h2>Shop</h2>
            <ul>
              <li><Link href="/products?source=orchard">Orchard apples</Link></li>
              <li><Link href="/products?seasonal=true">Seasonal fruit</Link></li>
              <li><Link href="/products?onSale=true">Offers</Link></li>
              <li><Link href="/products">All fruit</Link></li>
            </ul>
          </div>
          <div className="col-6 col-lg-2">
            <h2>Account</h2>
            <ul>
              <li><Link href="/account">Your account</Link></li>
              <li><Link href="/orders">Track an order</Link></li>
              <li><Link href="/cart">Cart</Link></li>
              <li><Link href="/register">Create account</Link></li>
            </ul>
          </div>
          <div className="col-6 col-lg-2">
            <h2>Business</h2>
            <ul>
              <li><Link href="/wholesale">Wholesale apples</Link></li>
              <li><Link href="/register/wholesale">Apply for wholesale</Link></li>
              <li><Link href="/login">Staff login</Link></li>
            </ul>
          </div>
          <div className="col-6 col-lg-2">
            <h2>Help</h2>
            <ul>
              <li>Delivery: 8am – 8pm</li>
              <li>Payment: cash on delivery</li>
              <li>Returns within 2 days</li>
            </ul>
          </div>
        </div>
        <div className="fb-footer-bottom d-flex flex-wrap justify-content-between gap-2">
          <span>© {new Date().getFullYear()} FruitBasket. All rights reserved.</span>
          <span>Prices include all taxes.</span>
        </div>
      </div>
    </footer>
  );
}
