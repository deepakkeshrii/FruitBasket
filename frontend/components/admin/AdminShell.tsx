'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { Loading } from '@/components/common/Feedback';
import { Icon, Logo, type IconName } from '@/components/common/Icon';
import { useAuth } from '@/features/auth/AuthProvider';
import { useRealtimeStatus } from '@/features/realtime/RealtimeProvider';

interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  /** Visible when the user holds any of these permissions. */
  any: string[];
}

export const ADMIN_NAV: { group: string; items: NavItem[] }[] = [
  { group: 'Overview', items: [{ href: '/admin/dashboard', label: 'Dashboard', icon: 'dashboard', any: ['dashboard.view'] }] },
  {
    group: 'Sales',
    items: [
      { href: '/admin/orders', label: 'Orders', icon: 'list', any: ['orders.view'] },
      { href: '/admin/returns', label: 'Returns', icon: 'back', any: ['returns.manage'] },
      { href: '/admin/customers', label: 'Customers', icon: 'users', any: ['customers.view'] },
      { href: '/admin/reviews', label: 'Reviews', icon: 'check', any: ['reviews.manage'] },
      { href: '/admin/wholesale', label: 'Wholesale', icon: 'store', any: ['wholesale.manage'] },
    ],
  },
  {
    group: 'Catalogue & stock',
    items: [
      { href: '/admin/products', label: 'Products', icon: 'tag', any: ['products.manage'] },
      { href: '/admin/categories', label: 'Categories', icon: 'list', any: ['categories.manage'] },
      { href: '/admin/inventory', label: 'Inventory', icon: 'box', any: ['inventory.view'] },
      { href: '/admin/orchard', label: 'Orchard harvests', icon: 'mountain', any: ['orchard.manage'] },
    ],
  },
  {
    group: 'Purchasing',
    items: [
      { href: '/admin/suppliers', label: 'Suppliers', icon: 'truck', any: ['suppliers.manage', 'procurement.view'] },
      { href: '/admin/procurement', label: 'Purchase orders', icon: 'list', any: ['procurement.view'] },
    ],
  },
  {
    group: 'Finance',
    items: [
      { href: '/admin/reports', label: 'Reports', icon: 'chart', any: ['reports.view'] },
      { href: '/admin/expenses', label: 'Expenses', icon: 'cash', any: ['expenses.manage'] },
    ],
  },
  {
    group: 'Administration',
    items: [
      { href: '/admin/staff', label: 'Staff & roles', icon: 'users', any: ['staff.manage'] },
      { href: '/admin/audit', label: 'Audit log', icon: 'shield', any: ['audit.view'] },
    ],
  },
];

export function AdminShell({ children }: { children: ReactNode }) {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const live = useRealtimeStatus();

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!loading && !user) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [loading, user, router, pathname]);

  if (loading || !user) return <div className="container py-5"><Loading label="Checking your access…" /></div>;
  if (!user.isStaff) {
    return (
      <div className="container py-5">
        <h1 className="h3">Staff only</h1>
        <p>This area is for FruitBasket staff. <Link href="/">Return to the shop</Link>.</p>
      </div>
    );
  }

  const perms = new Set(user.permissions);
  const groups = ADMIN_NAV.map((g) => ({ ...g, items: g.items.filter((i) => i.any.some((p) => perms.has(p))) })).filter((g) => g.items.length);

  return (
    <div className="fb-admin">
      <nav className={`fb-admin-sidebar ${open ? 'open' : ''}`} aria-label="Admin">
        <Link href="/admin/dashboard" className="brand text-decoration-none">
          <Logo size={26} /> FruitBasket
        </Link>
        {groups.map((g) => (
          <div key={g.group}>
            <div className="group">{g.group}</div>
            {g.items.map((i) => (
              <Link key={i.href} href={i.href} className={pathname.startsWith(i.href) ? 'active' : ''} aria-current={pathname.startsWith(i.href) ? 'page' : undefined}>
                <Icon name={i.icon} size={18} /> {i.label}
              </Link>
            ))}
          </div>
        ))}
        {user.permissions.includes('delivery.perform') && (
          <>
            <div className="group">Delivery</div>
            <Link href="/delivery"><Icon name="truck" size={18} /> My deliveries</Link>
          </>
        )}
        <div className="group">Shop</div>
        <Link href="/"><Icon name="store" size={18} /> View storefront</Link>
      </nav>
      <div className={`fb-admin-backdrop ${open ? 'open' : ''}`} onClick={() => setOpen(false)} aria-hidden="true" />
      <div className="fb-admin-main">
        <header className="fb-admin-topbar">
          <button type="button" className="fb-icon-btn border-0 bg-transparent d-lg-none" aria-label="Open menu" aria-expanded={open} onClick={() => setOpen(true)}>
            <Icon name="menu" />
          </button>
          <div className="small text-muted-fb d-none d-sm-block">
            Signed in as <strong className="text-body">{user.fullName}</strong> ({user.roles.map((r) => r.replace(/_/g, ' ')).join(', ')})
          </div>
          <div className="d-flex align-items-center gap-3 ms-auto">
            <span className={`fb-live ${live ? 'is-on' : ''}`} role="status" title={live ? 'Receiving live updates' : 'Reconnecting to live updates…'}>
              {live ? 'Live' : 'Offline'}
            </span>
            <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => logout().then(() => router.push('/login'))}>
              <Icon name="logout" size={16} /> Log out
            </button>
          </div>
        </header>
        <main id="main" className="fb-admin-content">
          {children}
        </main>
      </div>
    </div>
  );
}

/** Page heading used on every admin page. */
export function AdminPageHead({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="fb-page-head">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {actions && <div className="d-flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** Shows children only to users holding one of the permissions (UI convenience; the API enforces access). */
export function Can({ any, children }: { any: string[]; children: ReactNode }) {
  const { user } = useAuth();
  if (!user || !any.some((p) => user.permissions.includes(p))) return null;
  return <>{children}</>;
}

export function StatCard({ label, value, sub, alert }: { label: string; value: ReactNode; sub?: ReactNode; alert?: boolean }) {
  return (
    <div className={`fb-stat ${alert ? 'is-alert' : ''}`}>
      <div className="label">{label}</div>
      <div className="value">{value}</div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  );
}
