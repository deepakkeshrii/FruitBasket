'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { Field, Loading } from '@/components/common/Feedback';
import { api, ApiError, errorMessage } from '@/lib/api/client';
import { useAuth } from '@/features/auth/AuthProvider';
import type { User } from '@/types';

const safeNext = (n: string | null) => (n && n.startsWith('/') && !n.startsWith('//') && !n.startsWith('/admin') ? n : null);

function RegisterForm() {
  const { setUser } = useAuth();
  const router = useRouter();
  const next = safeNext(useSearchParams().get('next'));
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', password: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});
    try {
      const res = await api.post<{ user: User }>('/auth/register', { ...form, email: form.email.trim() });
      setUser(res.user);
      router.replace(next ?? '/account');
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fieldErrors);
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  const cls = (k: string) => `form-control ${errors[k] ? 'is-invalid' : ''}`;
  return (
    <div className="container">
      <div className="row justify-content-center">
        <div className="col-md-8 col-lg-6">
          <div className="fb-panel">
            <h1 className="h3 mb-1">Create your account</h1>
            <p className="text-muted-fb mb-4">Save addresses, keep your cart across devices and track every order.</p>
            {error && <div className="alert alert-danger" role="alert">{error}</div>}
            <form onSubmit={onSubmit} noValidate>
              <Field label="Full name" htmlFor="fullName" error={errors.fullName}>
                <input id="fullName" className={cls('fullName')} value={form.fullName} onChange={set('fullName')} autoComplete="name" required />
              </Field>
              <div className="row">
                <div className="col-sm-6">
                  <Field label="Email" htmlFor="email" error={errors.email}>
                    <input id="email" type="email" className={cls('email')} value={form.email} onChange={set('email')} autoComplete="email" required />
                  </Field>
                </div>
                <div className="col-sm-6">
                  <Field label="Mobile number" htmlFor="phone" error={errors.phone} hint="We call this number about deliveries">
                    <input id="phone" className={cls('phone')} value={form.phone} onChange={set('phone')} autoComplete="tel" inputMode="tel" required />
                  </Field>
                </div>
              </div>
              <Field label="Password" htmlFor="password" error={errors.password} hint="At least 8 characters, with a letter and a number">
                <input id="password" type="password" className={cls('password')} value={form.password} onChange={set('password')} autoComplete="new-password" required />
              </Field>
              <button type="submit" className="btn btn-primary w-100" disabled={busy}>
                {busy ? 'Creating account…' : 'Create account'}
              </button>
            </form>
            <hr className="my-4" />
            <p className="mb-1">
              Already have an account? <Link href={`/login${next ? `?next=${encodeURIComponent(next)}` : ''}`}>Log in</Link>
            </p>
            <p className="mb-0 small text-muted-fb">
              Ordering in bulk for a business? <Link href="/register/wholesale">Apply for wholesale pricing</Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="container"><Loading /></div>}>
      <RegisterForm />
    </Suspense>
  );
}
