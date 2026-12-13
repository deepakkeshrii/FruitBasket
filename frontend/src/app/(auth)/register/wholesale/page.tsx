'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Field } from '@/components/common/Feedback';
import { api, ApiError, errorMessage } from '@/lib/api/client';
import { BUSINESS_TYPES, INDIAN_STATES } from '@/lib/constants';
import { useAuth } from '@/features/auth/AuthProvider';
import type { User } from '@/types';

const initial = {
  fullName: '', email: '', phone: '', password: '',
  businessName: '', businessType: 'retailer', gstNumber: '', businessAddress: '', city: '', state: 'Delhi', pincode: '',
  expectedMonthlyVolumeKg: '',
};

export default function WholesaleRegisterPage() {
  const { setUser } = useAuth();
  const router = useRouter();
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const cls = (k: string, base = 'form-control') => `${base} ${errors[k] ? 'is-invalid' : ''}`;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});
    try {
      const res = await api.post<{ user: User }>('/auth/register/wholesale', {
        ...form,
        email: form.email.trim(),
        gstNumber: form.gstNumber.trim().toUpperCase() || null,
        expectedMonthlyVolumeKg: form.expectedMonthlyVolumeKg === '' ? null : Number(form.expectedMonthlyVolumeKg),
      });
      setUser(res.user);
      router.replace('/account?applied=1');
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fieldErrors);
      setError(errorMessage(err));
      setBusy(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  return (
    <div className="container">
      <div className="row justify-content-center">
        <div className="col-lg-9 col-xl-8">
          <div className="fb-panel">
            <h1 className="h3 mb-1">Apply for a wholesale account</h1>
            <p className="text-muted-fb mb-4">
              Wholesale accounts buy our own orchard apples in bulk at tiered prices. We review every application, usually within one working day.
              Until approved, you can still shop at retail prices.
            </p>
            {error && <div className="alert alert-danger" role="alert">{error}</div>}
            <form onSubmit={onSubmit} noValidate>
              <h2 className="h5 mt-2 mb-3">About you</h2>
              <div className="row">
                <div className="col-sm-6">
                  <Field label="Contact name" htmlFor="fullName" error={errors.fullName}>
                    <input id="fullName" className={cls('fullName')} value={form.fullName} onChange={set('fullName')} autoComplete="name" required />
                  </Field>
                </div>
                <div className="col-sm-6">
                  <Field label="Mobile number" htmlFor="phone" error={errors.phone}>
                    <input id="phone" className={cls('phone')} value={form.phone} onChange={set('phone')} autoComplete="tel" inputMode="tel" required />
                  </Field>
                </div>
                <div className="col-sm-6">
                  <Field label="Email" htmlFor="email" error={errors.email}>
                    <input id="email" type="email" className={cls('email')} value={form.email} onChange={set('email')} autoComplete="email" required />
                  </Field>
                </div>
                <div className="col-sm-6">
                  <Field label="Password" htmlFor="password" error={errors.password} hint="At least 8 characters, with a letter and a number">
                    <input id="password" type="password" className={cls('password')} value={form.password} onChange={set('password')} autoComplete="new-password" required />
                  </Field>
                </div>
              </div>

              <h2 className="h5 mt-3 mb-3">Your business</h2>
              <div className="row">
                <div className="col-sm-7">
                  <Field label="Business name" htmlFor="businessName" error={errors.businessName}>
                    <input id="businessName" className={cls('businessName')} value={form.businessName} onChange={set('businessName')} autoComplete="organization" required />
                  </Field>
                </div>
                <div className="col-sm-5">
                  <Field label="Business type" htmlFor="businessType" error={errors.businessType}>
                    <select id="businessType" className={cls('businessType', 'form-select')} value={form.businessType} onChange={set('businessType')}>
                      {BUSINESS_TYPES.map((b) => (
                        <option key={b.value} value={b.value}>{b.label}</option>
                      ))}
                    </select>
                  </Field>
                </div>
                <div className="col-sm-6">
                  <Field label="GSTIN (optional)" htmlFor="gstNumber" error={errors.gstNumber} hint="15 characters, for GST invoices">
                    <input id="gstNumber" className={cls('gstNumber')} value={form.gstNumber} onChange={set('gstNumber')} maxLength={15} />
                  </Field>
                </div>
                <div className="col-sm-6">
                  <Field label="Expected monthly volume in kg (optional)" htmlFor="volume" error={errors.expectedMonthlyVolumeKg}>
                    <input id="volume" type="number" min={0} className={cls('expectedMonthlyVolumeKg')} value={form.expectedMonthlyVolumeKg} onChange={set('expectedMonthlyVolumeKg')} />
                  </Field>
                </div>
                <div className="col-12">
                  <Field label="Business address" htmlFor="businessAddress" error={errors.businessAddress}>
                    <input id="businessAddress" className={cls('businessAddress')} value={form.businessAddress} onChange={set('businessAddress')} autoComplete="street-address" required />
                  </Field>
                </div>
                <div className="col-sm-4">
                  <Field label="City" htmlFor="city" error={errors.city}>
                    <input id="city" className={cls('city')} value={form.city} onChange={set('city')} required />
                  </Field>
                </div>
                <div className="col-sm-4">
                  <Field label="State" htmlFor="state" error={errors.state}>
                    <select id="state" className={cls('state', 'form-select')} value={form.state} onChange={set('state')}>
                      {INDIAN_STATES.map((s) => <option key={s}>{s}</option>)}
                    </select>
                  </Field>
                </div>
                <div className="col-sm-4">
                  <Field label="PIN code" htmlFor="pincode" error={errors.pincode}>
                    <input id="pincode" className={cls('pincode')} value={form.pincode} onChange={set('pincode')} inputMode="numeric" maxLength={6} required />
                  </Field>
                </div>
              </div>
              <button type="submit" className="btn btn-primary btn-lg w-100 mt-2" disabled={busy}>
                {busy ? 'Submitting…' : 'Submit application'}
              </button>
            </form>
            <p className="mt-4 mb-0 small text-muted-fb">
              Already have an account? <Link href="/login">Log in</Link>. Want to know more first? <Link href="/wholesale">How wholesale works</Link>.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
