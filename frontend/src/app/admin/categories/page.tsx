'use client';

import { useState, type FormEvent } from 'react';
import { AdminPageHead, Can } from '@/components/admin/AdminShell';
import { Modal } from '@/components/admin/Modal';
import { EmptyState, ErrorAlert, Field, Loading, StatusBadge } from '@/components/common/Feedback';
import { Icon } from '@/components/common/Icon';
import { useToast } from '@/components/common/Toast';
import { useApi } from '@/hooks/useApi';
import { ApiError, api, errorMessage } from '@/lib/api/client';
import type { Category } from '@/types';

interface Form {
  name: string;
  description: string;
  imageUrl: string;
  sortOrder: string;
  isActive: boolean;
}

const blank: Form = { name: '', description: '', imageUrl: '', sortOrder: '0', isActive: true };

const toBody = (f: Form) => ({
  name: f.name.trim(),
  description: f.description.trim() || null,
  imageUrl: f.imageUrl.trim() || null,
  sortOrder: f.sortOrder.trim() === '' ? 0 : Number(f.sortOrder),
  isActive: f.isActive,
});

export default function AdminCategoriesPage() {
  const toast = useToast();
  const { data, error, loading, reload } = useApi<{ data: Category[] }>('/categories', { includeInactive: true });
  const [editing, setEditing] = useState<Category | 'new' | null>(null);
  const [form, setForm] = useState<Form>(blank);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fe, setFe] = useState<Record<string, string>>({});
  const [toggling, setToggling] = useState<number | null>(null);

  function open(c: Category | 'new') {
    setEditing(c);
    setFormError(null);
    setFe({});
    setForm(
      c === 'new'
        ? { ...blank, sortOrder: String((data?.data.length ?? 0)) }
        : { name: c.name, description: c.description ?? '', imageUrl: c.imageUrl ?? '', sortOrder: String(c.sortOrder), isActive: c.isActive },
    );
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setSaving(true);
    setFormError(null);
    setFe({});
    try {
      if (editing === 'new') await api.post('/categories', toBody(form));
      else await api.put(`/categories/${editing.id}`, toBody(form));
      toast(editing === 'new' ? 'Category created.' : 'Category saved.');
      setEditing(null);
      await reload();
    } catch (err) {
      setFormError(errorMessage(err));
      if (err instanceof ApiError) setFe(err.fieldErrors);
    } finally {
      setSaving(false);
    }
  }

  async function toggle(c: Category) {
    setToggling(c.id);
    try {
      await api.put(`/categories/${c.id}`, toBody({ name: c.name, description: c.description ?? '', imageUrl: c.imageUrl ?? '', sortOrder: String(c.sortOrder), isActive: !c.isActive }));
      toast(c.isActive ? `${c.name} hidden from the shop.` : `${c.name} is visible in the shop.`);
      await reload();
    } catch (err) {
      toast(errorMessage(err), 'danger');
    } finally {
      setToggling(null);
    }
  }

  async function remove(c: Category) {
    if (!window.confirm(`Delete the ${c.name} category? This cannot be undone.`)) return;
    setToggling(c.id);
    try {
      await api.delete(`/categories/${c.id}`);
      toast(`${c.name} deleted.`);
      await reload();
    } catch (err) {
      toast(errorMessage(err), 'danger');
    } finally {
      setToggling(null);
    }
  }

  const cats = data?.data ?? [];

  return (
    <>
      <AdminPageHead
        title="Categories"
        description="Group products in the shop. Inactive categories and their products are hidden from customers."
        actions={
          <Can any={['categories.manage']}>
            <button type="button" className="btn btn-primary" onClick={() => open('new')}>
              <Icon name="plus" size={18} /> Add category
            </button>
          </Can>
        }
      />

      {error ? (
        <ErrorAlert message={error} onRetry={reload} />
      ) : loading && !data ? (
        <Loading label="Loading categories…" />
      ) : cats.length === 0 ? (
        <EmptyState title="No categories yet">Add a category before adding products.</EmptyState>
      ) : (
        <div className="table-responsive fb-table">
          <table className="table align-middle">
            <thead>
              <tr>
                <th scope="col">Category</th>
                <th scope="col" className="num">Order</th>
                <th scope="col" className="num">Active products</th>
                <th scope="col">Status</th>
                <th scope="col"><span className="visually-hidden">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {cats.map((c) => (
                <tr key={c.id}>
                  <td>
                    <div className="d-flex align-items-center gap-2">
                      {c.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={c.imageUrl} alt="" className="fb-thumb" width={44} height={44} />
                      ) : (
                        <span className="fb-thumb d-inline-block" aria-hidden="true" />
                      )}
                      <div>
                        <div className="fw-semibold">{c.name}</div>
                        {c.description && <div className="small text-muted-fb text-truncate" style={{ maxWidth: 360 }}>{c.description}</div>}
                      </div>
                    </div>
                  </td>
                  <td className="num">{c.sortOrder}</td>
                  <td className="num">{c.productCount}</td>
                  <td>
                    <StatusBadge status={c.isActive ? 'active' : 'inactive'} />
                  </td>
                  <td className="text-end text-nowrap">
                    <Can any={['categories.manage']}>
                      <button type="button" className="btn btn-sm btn-outline-secondary me-1" onClick={() => open(c)}>
                        <Icon name="edit" size={16} /> Edit
                      </button>
                      <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => toggle(c)} disabled={toggling === c.id}>
                        {toggling === c.id && <span className="spinner-border spinner-border-sm me-1" aria-hidden="true" />}
                        {c.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                      {c.productCount === 0 && (
                        <button type="button" className="btn btn-sm btn-outline-danger ms-1" aria-label={`Delete ${c.name}`} onClick={() => remove(c)} disabled={toggling === c.id}>
                          <Icon name="trash" size={16} />
                        </button>
                      )}
                    </Can>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={editing !== null}
        title={editing === 'new' ? 'Add category' : 'Edit category'}
        onClose={() => !saving && setEditing(null)}
        footer={
          <>
            <button type="button" className="btn btn-outline-secondary" onClick={() => setEditing(null)} disabled={saving}>
              Cancel
            </button>
            <button type="submit" form="category-form" className="btn btn-primary" disabled={saving}>
              {saving && <span className="spinner-border spinner-border-sm me-2" aria-hidden="true" />}
              {editing === 'new' ? 'Create category' : 'Save changes'}
            </button>
          </>
        }
      >
        <form id="category-form" onSubmit={submit} noValidate>
          {formError && <ErrorAlert message={formError} />}
          <Field label="Name" htmlFor="cat-name" error={fe.name}>
            <input id="cat-name" className={`form-control ${fe.name ? 'is-invalid' : ''}`} value={form.name} maxLength={80} required onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </Field>
          <Field label="Description" htmlFor="cat-description" error={fe.description}>
            <textarea id="cat-description" className="form-control" rows={3} maxLength={500} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          </Field>
          <Field label="Image URL (optional)" htmlFor="cat-imageUrl" error={fe.imageUrl} hint="For example, /images/products/apple-red.svg">
            <input id="cat-imageUrl" className="form-control" value={form.imageUrl} maxLength={500} onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} />
          </Field>
          <Field label="Display order" htmlFor="cat-sortOrder" error={fe.sortOrder} hint="Lower numbers appear first">
            <input id="cat-sortOrder" type="number" min={0} max={1000} className="form-control" value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: e.target.value })} />
          </Field>
          <div className="form-check form-switch">
            <input id="cat-active" type="checkbox" role="switch" className="form-check-input" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} />
            <label htmlFor="cat-active" className="form-check-label">
              Active (visible in the shop)
            </label>
          </div>
        </form>
      </Modal>
    </>
  );
}
