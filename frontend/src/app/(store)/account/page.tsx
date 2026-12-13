'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import { AddressFields, addressPayload, emptyAddress, type AddressForm } from '@/components/account/AddressFields';
import { RequireAuth } from '@/components/account/RequireAuth';
import { Modal } from '@/components/admin/Modal';
import { ErrorAlert, Field, Loading, StatusBadge } from '@/components/common/Feedback';
import { Icon } from '@/components/common/Icon';
import { useToast } from '@/components/common/Toast';
import { useAuth } from '@/features/auth/AuthProvider';
import { useApi } from '@/hooks/useApi';
import { api, ApiError, errorMessage } from '@/lib/api/client';
import { RatingStars } from '@/components/common/RatingStars';
import { useRealtime } from '@/features/realtime/RealtimeProvider';
import type { Address, MyReview, User } from '@/types';

type Tab = 'profile' | 'addresses' | 'reviews' | 'password';

function WholesaleStatus({ user, justApplied }: { user: User; justApplied: boolean }) {
  const w = user.wholesale;
  if (!w) {
    return (
      <div className="fb-panel fb-panel-cream mb-4">
        <h2 className="h6 mb-1">Buying for a business?</h2>
        <p className="small mb-2">Approved wholesale accounts get tiered prices on bulk orchard apples.</p>
        <Link href="/wholesale" className="small">How wholesale works</Link>
      </div>
    );
  }
  const text: Record<string, string> = {
    pending: 'We are reviewing your application, usually within one working day. You can shop at retail prices meanwhile.',
    approved: 'Wholesale prices are active on orchard apples. Minimum quantities apply per product.',
    rejected: 'Your wholesale application was not approved. You can still shop at retail prices.',
    suspended: 'Your wholesale account is suspended. Contact us to restore it.',
  };
  return (
    <div className={`alert ${w.status === 'approved' ? 'alert-success' : w.status === 'pending' ? 'alert-info' : 'alert-warning'} mb-4`} role="status">
      {justApplied && w.status === 'pending' && <strong className="d-block mb-1">Application received. Thank you.</strong>}
      <div className="d-flex flex-wrap gap-2 align-items-center mb-1">
        <strong>{w.businessName}</strong> <StatusBadge status={w.status} label={`Wholesale ${w.status}`} />
      </div>
      <div className="small">{text[w.status]}</div>
      {w.reviewNotes && <div className="small mt-1">Note from our team: {w.reviewNotes}</div>}
    </div>
  );
}

function ProfileForm({ user }: { user: User }) {
  const { setUser } = useAuth();
  const toast = useToast();
  const [form, setForm] = useState({
    fullName: user.fullName,
    phone: user.phone ?? '',
    alternatePhone: user.profile?.alternatePhone ?? '',
    dateOfBirth: user.profile?.dateOfBirth?.slice(0, 10) ?? '',
    newsletterOptIn: user.profile?.newsletterOptIn ?? false,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const set = (k: 'fullName' | 'phone' | 'alternatePhone' | 'dateOfBirth') => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const cls = (k: string) => `form-control ${errors[k] ? 'is-invalid' : ''}`;

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      const res = await api.put<{ user: User }>('/account/profile', form);
      setUser(res.user);
      toast('Profile saved.');
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fieldErrors);
      toast(errorMessage(err), 'danger');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} noValidate className="fb-panel">
      <h2 className="h5 mb-3">Profile</h2>
      <div className="row">
        <div className="col-sm-6">
          <Field label="Full name" htmlFor="p-name" error={errors.fullName}>
            <input id="p-name" className={cls('fullName')} value={form.fullName} onChange={set('fullName')} autoComplete="name" />
          </Field>
        </div>
        <div className="col-sm-6">
          <Field label="Email" htmlFor="p-email" hint="Contact us to change your login email">
            <input id="p-email" className="form-control" value={user.email} readOnly disabled />
          </Field>
        </div>
        <div className="col-sm-6">
          <Field label="Mobile number" htmlFor="p-phone" error={errors.phone}>
            <input id="p-phone" className={cls('phone')} value={form.phone} onChange={set('phone')} autoComplete="tel" inputMode="tel" />
          </Field>
        </div>
        <div className="col-sm-6">
          <Field label="Alternate number (optional)" htmlFor="p-alt" error={errors.alternatePhone}>
            <input id="p-alt" className={cls('alternatePhone')} value={form.alternatePhone} onChange={set('alternatePhone')} inputMode="tel" />
          </Field>
        </div>
        <div className="col-sm-6">
          <Field label="Date of birth (optional)" htmlFor="p-dob" error={errors.dateOfBirth}>
            <input id="p-dob" type="date" className={cls('dateOfBirth')} value={form.dateOfBirth} onChange={set('dateOfBirth')} />
          </Field>
        </div>
      </div>
      <div className="form-check mb-3">
        <input id="p-news" type="checkbox" className="form-check-input" checked={form.newsletterOptIn} onChange={(e) => setForm({ ...form, newsletterOptIn: e.target.checked })} />
        <label htmlFor="p-news" className="form-check-label">Email me about new harvests and offers</label>
      </div>
      <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button>
    </form>
  );
}

function AddressBook({ user }: { user: User }) {
  const toast = useToast();
  const { data, error, loading, reload } = useApi<{ data: Address[] }>('/account/addresses');
  const [editing, setEditing] = useState<{ id: number | null; form: AddressForm; isDefault: boolean } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const open = (a?: Address) =>
    setEditing(
      a
        ? { id: a.id, isDefault: a.isDefault, form: { label: a.label, fullName: a.fullName, phone: a.phone, line1: a.line1, line2: a.line2 ?? '', landmark: a.landmark ?? '', city: a.city, state: a.state, pincode: a.pincode } }
        : { id: null, isDefault: !data?.data.length, form: emptyAddress(user.fullName, user.phone ?? '') },
    );

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setErrors({});
    const body = { ...addressPayload(editing.form), isDefault: editing.isDefault };
    try {
      if (editing.id) await api.put(`/account/addresses/${editing.id}`, body);
      else await api.post('/account/addresses', body);
      setEditing(null);
      toast('Address saved.');
      await reload();
    } catch (err) {
      if (err instanceof ApiError) setErrors(err.fieldErrors);
      else toast(errorMessage(err), 'danger');
    } finally {
      setBusy(false);
    }
  }

  async function remove(a: Address) {
    if (!window.confirm(`Delete the address "${a.label}"?`)) return;
    try {
      await api.delete(`/account/addresses/${a.id}`);
      toast('Address deleted.');
      await reload();
    } catch (err) {
      toast(errorMessage(err), 'danger');
    }
  }

  return (
    <div className="fb-panel">
      <div className="d-flex justify-content-between align-items-center gap-2 mb-3">
        <h2 className="h5 mb-0">Saved addresses</h2>
        <button type="button" className="btn btn-sm btn-primary" onClick={() => open()}><Icon name="plus" size={16} /> Add address</button>
      </div>
      {error && <ErrorAlert message={error} onRetry={reload} />}
      {loading && !data && <Loading />}
      {data && !data.data.length && <p className="text-muted-fb mb-0">No saved addresses yet. Add one to check out faster.</p>}
      <div className="row g-3">
        {data?.data.map((a) => (
          <div key={a.id} className="col-md-6">
            <div className="border rounded-3 p-3 h-100 d-flex flex-column">
              <div className="d-flex justify-content-between gap-2">
                <strong>{a.label}</strong>
                {a.isDefault && <span className="fb-status is-success">Default</span>}
              </div>
              <address className="small mb-2 mt-1">
                {a.fullName}, {a.phone}
                <br />
                {[a.line1, a.line2, a.landmark].filter(Boolean).join(', ')}
                <br />
                {a.city}, {a.state} {a.pincode}
              </address>
              <div className="mt-auto d-flex gap-3">
                <button type="button" className="btn btn-link btn-sm p-0" onClick={() => open(a)}><Icon name="edit" size={14} /> Edit</button>
                <button type="button" className="btn btn-link btn-sm p-0 text-danger" onClick={() => remove(a)}><Icon name="trash" size={14} /> Delete</button>
              </div>
            </div>
          </div>
        ))}
      </div>

      <Modal
        open={!!editing}
        title={editing?.id ? 'Edit address' : 'Add address'}
        onClose={() => !busy && setEditing(null)}
        size="lg"
        footer={
          <>
            <button type="button" className="btn btn-outline-secondary" onClick={() => setEditing(null)} disabled={busy}>Cancel</button>
            <button type="submit" form="address-form" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save address'}</button>
          </>
        }
      >
        {editing && (
          <form id="address-form" onSubmit={save} noValidate>
            <AddressFields value={editing.form} onChange={(form) => setEditing({ ...editing, form })} errors={errors} idPrefix="ab" />
            <div className="form-check">
              <input id="ab-default" type="checkbox" className="form-check-input" checked={editing.isDefault} onChange={(e) => setEditing({ ...editing, isDefault: e.target.checked })} />
              <label htmlFor="ab-default" className="form-check-label">Use as my default delivery address</label>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

function MyReviews() {
  const { data, error, loading, reload } = useApi<{ data: (MyReview & { product: { name: string; slug: string } })[] }>('/account/reviews');
  useRealtime(['review.moderated'], () => void reload());
  return (
    <div className="fb-panel">
      <h2 className="h5 mb-3">My reviews</h2>
      {error && <ErrorAlert message={error} onRetry={reload} />}
      {loading && !data && <Loading />}
      {data && !data.data.length && (
        <p className="text-muted-fb mb-0">
          You have not reviewed anything yet. After an order is delivered you can rate the fruit from <Link href="/orders">your orders</Link>.
        </p>
      )}
      {data?.data.map((r) => (
        <article key={r.id} className="fb-review">
          <div className="d-flex flex-wrap justify-content-between gap-2">
            <Link href={`/products/${r.product.slug}#reviews`} className="fw-semibold">{r.product.name}</Link>
            <StatusBadge status={r.status} label={r.status === 'approved' ? 'Published' : r.status === 'pending' ? 'Awaiting approval' : 'Not published'} />
          </div>
          <RatingStars value={r.rating} />
          {r.title && <div className="fw-semibold mt-1">{r.title}</div>}
          {r.body && <p className="mb-1">{r.body}</p>}
          {r.status === 'rejected' && r.moderationNote && <p className="small text-danger mb-1">Reason: {r.moderationNote}</p>}
          {r.reply && <div className="reply small"><strong>Reply from FruitBasket:</strong> {r.reply.text}</div>}
        </article>
      ))}
    </div>
  );
}

function PasswordForm() {
  const toast = useToast();
  const [form, setForm] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (form.newPassword !== form.confirm) {
      setErrors({ confirm: 'The new passwords do not match.' });
      return;
    }
    setBusy(true);
    setErrors({});
    try {
      const res = await api.put<{ message: string }>('/auth/password', { currentPassword: form.currentPassword, newPassword: form.newPassword });
      toast(res.message);
      setForm({ currentPassword: '', newPassword: '', confirm: '' });
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      else setErrors({ currentPassword: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  }
  const cls = (k: string) => `form-control ${errors[k] ? 'is-invalid' : ''}`;
  return (
    <form onSubmit={save} noValidate className="fb-panel" style={{ maxWidth: 520 }}>
      <h2 className="h5 mb-3">Change password</h2>
      <Field label="Current password" htmlFor="pw-cur" error={errors.currentPassword}>
        <input id="pw-cur" type="password" className={cls('currentPassword')} value={form.currentPassword} onChange={(e) => setForm({ ...form, currentPassword: e.target.value })} autoComplete="current-password" />
      </Field>
      <Field label="New password" htmlFor="pw-new" error={errors.newPassword} hint="At least 8 characters, with a letter and a number">
        <input id="pw-new" type="password" className={cls('newPassword')} value={form.newPassword} onChange={(e) => setForm({ ...form, newPassword: e.target.value })} autoComplete="new-password" />
      </Field>
      <Field label="Confirm new password" htmlFor="pw-conf" error={errors.confirm}>
        <input id="pw-conf" type="password" className={cls('confirm')} value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} autoComplete="new-password" />
      </Field>
      <p className="small text-muted-fb">Changing your password signs you out on your other devices.</p>
      <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Updating…' : 'Update password'}</button>
    </form>
  );
}

function AccountView({ user }: { user: User }) {
  const { logout } = useAuth();
  const router = useRouter();
  const justApplied = useSearchParams().get('applied') === '1';
  const [tab, setTab] = useState<Tab>('profile');
  const tabs: { key: Tab; label: string }[] = [
    { key: 'profile', label: 'Profile' },
    { key: 'addresses', label: 'Addresses' },
    { key: 'reviews', label: 'My reviews' },
    { key: 'password', label: 'Password' },
  ];

  return (
    <div className="container py-4 py-lg-5">
      <div className="d-flex flex-wrap justify-content-between align-items-end gap-2 mb-4">
        <div>
          <h1 className="h2 mb-1">Hello, {user.fullName.split(' ')[0]}</h1>
          <p className="text-muted-fb mb-0">{user.email}</p>
        </div>
        <div className="d-flex flex-wrap gap-2">
          <Link href="/orders" className="btn btn-primary"><Icon name="box" size={18} /> Your orders</Link>
          {user.isStaff && <Link href="/admin/dashboard" className="btn btn-outline-primary">Staff dashboard</Link>}
          {user.permissions.includes('delivery.perform') && <Link href="/delivery" className="btn btn-outline-primary">My deliveries</Link>}
          <button type="button" className="btn btn-outline-secondary" onClick={() => logout().then(() => router.push('/'))}>
            <Icon name="logout" size={18} /> Log out
          </button>
        </div>
      </div>

      <WholesaleStatus user={user} justApplied={justApplied} />

      <ul className="nav nav-pills mb-3 gap-1" role="tablist">
        {tabs.map((t) => (
          <li key={t.key} className="nav-item" role="presentation">
            <button type="button" role="tab" aria-selected={tab === t.key} className={`nav-link ${tab === t.key ? 'active' : ''}`} onClick={() => setTab(t.key)}>
              {t.label}
            </button>
          </li>
        ))}
      </ul>
      <div role="tabpanel">
        {tab === 'profile' && <ProfileForm user={user} />}
        {tab === 'addresses' && <AddressBook user={user} />}
        {tab === 'reviews' && <MyReviews />}
        {tab === 'password' && <PasswordForm />}
      </div>
    </div>
  );
}

export default function AccountPage() {
  return (
    <RequireAuth>
      {(user) => (
        <Suspense fallback={<div className="container py-5"><Loading /></div>}>
          <AccountView user={user} />
        </Suspense>
      )}
    </RequireAuth>
  );
}

