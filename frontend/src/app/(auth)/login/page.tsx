'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { Field, Loading } from '@/components/common/Feedback';
import { ApiError, errorMessage } from '@/lib/api/client';
import { homeFor, useAuth } from '@/features/auth/AuthProvider';
import type { User } from '@/types';

/** Only allow same-site relative redirects. */
const safeNext = (n: string | null) => (n && n.startsWith('/') && !n.startsWith('//') ? n : null);

function LoginForm() {
  const { login, user, loading } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get('next'));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const go = (u: User) => router.replace(next && (u.isStaff || !next.startsWith('/admin')) ? next : homeFor(u));

  useEffect(() => {
    if (!loading && user) go(user);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      go(await login(email.trim(), password));
    } catch (err) {
      if (err instanceof ApiError) setFieldErrors(err.fieldErrors);
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <div className="container">
      <div className="row justify-content-center">
        <div className="col-md-7 col-lg-5">
          <div className="fb-panel">
            <h1 className="h3 mb-1">Log in</h1>
            <p className="text-muted-fb mb-4">Welcome back. Log in to see your cart, orders and saved addresses.</p>
            {error && (
              <div className="alert alert-danger" role="alert">
                {error}
              </div>
            )}
            <form onSubmit={onSubmit} noValidate>
              <Field label="Email" htmlFor="email" error={fieldErrors.email}>
                <input id="email" type="email" className={`form-control ${fieldErrors.email ? 'is-invalid' : ''}`} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required autoFocus />
              </Field>
              <Field label="Password" htmlFor="password" error={fieldErrors.password}>
                <input id="password" type="password" className={`form-control ${fieldErrors.password ? 'is-invalid' : ''}`} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
              </Field>
              <button type="submit" className="btn btn-primary w-100" disabled={busy}>
                {busy ? 'Logging in…' : 'Log in'}
              </button>
            </form>
            <hr className="my-4" />
            <p className="mb-1">
              New to FruitBasket? <Link href={`/register${next ? `?next=${encodeURIComponent(next)}` : ''}`}>Create an account</Link>
            </p>
            <p className="mb-0 small text-muted-fb">
              Buying for a shop, hotel or restaurant? <Link href="/register/wholesale">Apply for a wholesale account</Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="container"><Loading /></div>}>
      <LoginForm />
    </Suspense>
  );
}
