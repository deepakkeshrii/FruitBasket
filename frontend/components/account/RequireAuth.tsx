'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { Loading } from '@/components/common/Feedback';
import { useAuth } from '@/features/auth/AuthProvider';
import type { User } from '@/types';

/** Renders children only for a logged-in user; otherwise sends them to login and back here afterwards. */
export function RequireAuth({ children }: { children: (user: User) => ReactNode }) {
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (!loading && !user) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
  }, [loading, user, router, pathname]);

  if (loading || !user) return <div className="container py-5"><Loading /></div>;
  return <>{children(user)}</>;
}
