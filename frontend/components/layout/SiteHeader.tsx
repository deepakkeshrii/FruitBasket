'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { Icon, Logo } from '@/components/common/Icon';
import { useAuth } from '@/features/auth/AuthProvider';
import { useCart } from '@/features/cart/CartProvider';
import { SITE } from '@/lib/constants';

const NAV = [
  { href: '/products', label: 'Shop all' },
  { href: '/products?source=orchard', label: 'Orchard apples' },
  { href: '/products?seasonal=true', label: 'Seasonal' },
  { href: '/products?onSale=true', label: 'Offers' },
  { href: '/wholesale', label: 'Wholesale' },
];

export function SiteHeader() {
  const { user, logout } = useAuth();
  const { count } = useCart();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');

  useEffect(() => setOpen(false), [pathname]);

  const onSearch = (e: FormEvent) => {
    e.preventDefault();
    router.push(q.trim() ? `/products?search=${encodeURIComponent(q.trim())}` : '/products');
  };

  return (
    <>
      <div className="fb-topbar">
        <div className="container d-flex justify-content-between gap-3">
          <span>Free delivery on orders over ₹499 · Cash on delivery across {SITE.serviceArea}</span>
          <a href={`tel:${SITE.phone.replace(/\s/g, '')}`} className="d-none d-md-inline">
            Call {SITE.phone}
          </a>
        </div>
      </div>
      <header className="fb-header">
        <nav className="navbar navbar-expand-lg py-2" aria-label="Main">
          <div className="container gap-2">
            <Link href="/" className="navbar-brand me-lg-4">
              <Logo />
              FruitBasket
            </Link>

            <div className="d-flex align-items-center gap-1 order-lg-3">
              {user ? (
                <div className="dropdown">
                  <Link href={user.isStaff ? '/admin/dashboard' : '/account'} className="fb-icon-btn" aria-label="Your account">
                    <Icon name="user" />
                    <span className="d-none d-xl-inline">{user.fullName.split(' ')[0]}</span>
                  </Link>
                </div>
              ) : (
                <Link href="/login" className="fb-icon-btn">
                  <Icon name="user" />
                  <span className="d-none d-sm-inline">Log in</span>
                </Link>
              )}
              <Link href="/cart" className="fb-icon-btn" aria-label={`Cart, ${count} items`}>
                <Icon name="cart" />
                {count > 0 && <span className="fb-badge">{count}</span>}
              </Link>
              <button
                className="fb-icon-btn border-0 bg-transparent d-lg-none"
                type="button"
                aria-expanded={open}
                aria-controls="main-nav"
                aria-label="Menu"
                onClick={() => setOpen((o) => !o)}
              >
                <Icon name={open ? 'close' : 'menu'} />
              </button>
            </div>

            <div id="main-nav" className={`collapse navbar-collapse ${open ? 'show' : ''}`}>
              <ul className="navbar-nav me-auto">
                {NAV.map((n) => (
                  <li className="nav-item" key={n.href}>
                    <Link href={n.href} className={`nav-link ${pathname === n.href ? 'active' : ''}`}>
                      {n.label}
                    </Link>
                  </li>
                ))}
                {user?.isStaff && (
                  <li className="nav-item">
                    <Link href={user.permissions.length === 1 && user.roles.includes('delivery_staff') ? '/delivery' : '/admin/dashboard'} className="nav-link">
                      Staff area
                    </Link>
                  </li>
                )}
                {user && (
                  <li className="nav-item d-lg-none">
                    <button type="button" className="nav-link btn btn-link px-0" onClick={() => logout().then(() => router.push('/'))}>
                      Log out
                    </button>
                  </li>
                )}
              </ul>
              <form className="fb-search my-2 my-lg-0 me-lg-2" role="search" onSubmit={onSearch}>
                <Icon name="search" size={18} />
                <label htmlFor="site-search" className="visually-hidden">
                  Search fruit
                </label>
                <input
                  id="site-search"
                  className="form-control"
                  type="search"
                  placeholder="Search apples, mangoes…"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                />
              </form>
            </div>
          </div>
        </nav>
      </header>
    </>
  );
}
