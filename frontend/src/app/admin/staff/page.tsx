'use client';

import { useState, type FormEvent } from 'react';
import { AdminPageHead } from '@/components/admin/AdminShell';
import { Modal } from '@/components/admin/Modal';
import { EmptyState, ErrorAlert, Field, Loading, StatusBadge } from '@/components/common/Feedback';
import { Icon } from '@/components/common/Icon';
import { useToast } from '@/components/common/Toast';
import { useAuth } from '@/features/auth/AuthProvider';
import { useApi } from '@/hooks/useApi';
import { api, ApiError, errorMessage } from '@/lib/api/client';
import { formatDate, humanize } from '@/lib/utils/format';

interface Role {
  code: string;
  name: string;
  description: string;
  isStaff: boolean;
  permissions: string[];
}

interface StaffMember {
  id: number;
  fullName: string;
  email: string;
  phone: string | null;
  status: 'active' | 'suspended';
  roles: string[];
  lastLoginAt: string | null;
  createdAt: string;
}

export default function StaffPage() {
  const staff = useApi<{ data: StaffMember[] }>('/admin/staff');
  const roles = useApi<{ data: Role[] }>('/admin/roles');
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [showRoles, setShowRoles] = useState(false);
  const { user } = useAuth();

  const staffRoles = roles.data?.data.filter((r) => r.isStaff) ?? [];
  const roleName = (code: string) => roles.data?.data.find((r) => r.code === code)?.name ?? humanize(code);
  const error = staff.error ?? roles.error;
  const retry = () => {
    if (staff.error) void staff.reload();
    if (roles.error) void roles.reload();
  };

  return (
    <>
      <AdminPageHead
        title="Staff and roles"
        description="Create staff accounts and choose what each person can do. Role changes sign the person out so new access applies straight away."
        actions={
          <>
            <button type="button" className="btn btn-outline-secondary" onClick={() => setShowRoles(true)} disabled={!roles.data}>
              What roles can do
            </button>
            <button type="button" className="btn btn-primary" onClick={() => setCreating(true)} disabled={!roles.data}>
              <Icon name="plus" size={18} /> Add staff member
            </button>
          </>
        }
      />
      {error && <ErrorAlert message={error} onRetry={retry} />}
      {(staff.loading || roles.loading) && !staff.data && <Loading label="Loading staff…" />}
      {staff.data && staff.data.data.length === 0 && (
        <div className="fb-panel"><EmptyState title="No staff accounts">Add your first staff member to get started.</EmptyState></div>
      )}
      {staff.data && staff.data.data.length > 0 && (
        <div className="fb-table table-responsive">
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Contact</th>
                <th>Roles</th>
                <th>Status</th>
                <th>Last sign-in</th>
                <th><span className="visually-hidden">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {staff.data.data.map((s) => (
                <tr key={s.id}>
                  <td>
                    <span className="fw-semibold">{s.fullName}</span>
                    {s.id === user?.id && <span className="small text-muted-fb ms-1">(you)</span>}
                    <div className="small text-muted-fb">Added {formatDate(s.createdAt)}</div>
                  </td>
                  <td className="small">
                    {s.email}
                    {s.phone && <div className="text-muted-fb">{s.phone}</div>}
                  </td>
                  <td className="small">{s.roles.map(roleName).join(', ')}</td>
                  <td><StatusBadge status={s.status} /></td>
                  <td className="text-nowrap small">{s.lastLoginAt ? formatDate(s.lastLoginAt, true) : 'Never'}</td>
                  <td className="text-end">
                    <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setEditing(s)} disabled={!roles.data}>
                      <Icon name="edit" size={16} /> Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {creating && (
        <CreateStaffModal
          roles={staffRoles}
          onClose={() => setCreating(false)}
          onDone={() => {
            setCreating(false);
            void staff.reload();
          }}
        />
      )}
      {editing && (
        <EditStaffModal
          member={editing}
          roles={staffRoles}
          isSelf={editing.id === user?.id}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            void staff.reload();
          }}
        />
      )}
      <Modal open={showRoles} title="Roles and permissions" size="lg" onClose={() => setShowRoles(false)}>
        <dl className="mb-0">
          {staffRoles.map((r) => (
            <div key={r.code} className="mb-3">
              <dt>{r.name}</dt>
              <dd className="mb-1">{r.description}</dd>
              <dd className="small text-muted-fb">{r.permissions.join(', ') || 'No permissions'}</dd>
            </div>
          ))}
        </dl>
      </Modal>
    </>
  );
}

function RolePicker({ roles, value, onChange, error }: { roles: Role[]; value: string[]; onChange: (v: string[]) => void; error?: string }) {
  return (
    <fieldset className="mb-3">
      <legend className="form-label fs-6">Roles</legend>
      <div className="row g-2">
        {roles.map((r) => (
          <div key={r.code} className="col-sm-6">
            <div className="form-check">
              <input
                id={`role-${r.code}`}
                type="checkbox"
                className={`form-check-input ${error ? 'is-invalid' : ''}`}
                checked={value.includes(r.code)}
                onChange={(e) => onChange(e.target.checked ? [...value, r.code] : value.filter((x) => x !== r.code))}
              />
              <label htmlFor={`role-${r.code}`} className="form-check-label">
                {r.name}
                <span className="d-block small text-muted-fb">{r.description}</span>
              </label>
            </div>
          </div>
        ))}
      </div>
      {error && <div className="invalid-feedback d-block">{error}</div>}
    </fieldset>
  );
}

function CreateStaffModal({ roles, onClose, onDone }: { roles: Role[]; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [form, setForm] = useState({ fullName: '', email: '', phone: '', password: '' });
  const [selected, setSelected] = useState<string[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    const v: Record<string, string> = {};
    if (form.fullName.trim().length < 2) v.fullName = 'Enter the full name.';
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) v.email = 'Enter a valid email address.';
    if (!form.phone.trim()) v.phone = 'Enter a phone number.';
    if (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) v.password = 'Use at least 8 characters with a letter and a number.';
    if (!selected.length) v.roles = 'Choose at least one role.';
    setErrors(v);
    if (Object.keys(v).length) return;
    setBusy(true);
    setErr(null);
    try {
      await api.post('/admin/staff', { ...form, fullName: form.fullName.trim(), email: form.email.trim(), roles: selected });
      toast(`${form.fullName.trim()} can now sign in.`);
      onDone();
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fieldErrors).length) setErrors(e.fieldErrors);
      else setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const inv = (k: string) => (errors[k] ? 'is-invalid' : '');
  return (
    <Modal
      open
      title="Add staff member"
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" form="staff-create" className="btn btn-primary" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
        </>
      }
    >
      <form id="staff-create" onSubmit={submit} noValidate autoComplete="off">
        {err && <div className="alert alert-danger py-2 small" role="alert">{err}</div>}
        <div className="row g-2">
          <div className="col-md-6">
            <Field label="Full name" htmlFor="st-name" error={errors.fullName}>
              <input id="st-name" className={`form-control ${inv('fullName')}`} value={form.fullName} onChange={set('fullName')} maxLength={120} />
            </Field>
          </div>
          <div className="col-md-6">
            <Field label="Phone" htmlFor="st-phone" error={errors.phone}>
              <input id="st-phone" type="tel" inputMode="tel" className={`form-control ${inv('phone')}`} value={form.phone} onChange={set('phone')} />
            </Field>
          </div>
          <div className="col-md-6">
            <Field label="Email" htmlFor="st-email" error={errors.email}>
              <input id="st-email" type="email" className={`form-control ${inv('email')}`} value={form.email} onChange={set('email')} />
            </Field>
          </div>
          <div className="col-md-6">
            <Field label="Temporary password" htmlFor="st-pass" error={errors.password} hint="Share it privately; they can change it after signing in.">
              <input id="st-pass" type="password" autoComplete="new-password" className={`form-control ${inv('password')}`} value={form.password} onChange={set('password')} />
            </Field>
          </div>
        </div>
        <RolePicker roles={roles} value={selected} onChange={setSelected} error={errors.roles} />
      </form>
    </Modal>
  );
}

function EditStaffModal({ member, roles, isSelf, onClose, onDone }: { member: StaffMember; roles: Role[]; isSelf: boolean; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const staffCodes = new Set(roles.map((r) => r.code));
  const initialRoles = member.roles.filter((r) => staffCodes.has(r));
  const [selected, setSelected] = useState<string[]>(initialRoles);
  const [status, setStatus] = useState(member.status);
  const [err, setErr] = useState<string | null>(null);
  const [roleErr, setRoleErr] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const rolesChanged = selected.length !== initialRoles.length || selected.some((r) => !initialRoles.includes(r));
  const statusChanged = status !== member.status;

  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!selected.length) {
      setRoleErr('Choose at least one role.');
      return;
    }
    if (!rolesChanged && !statusChanged) {
      onClose();
      return;
    }
    setBusy(true);
    setErr(null);
    setRoleErr(undefined);
    try {
      await api.patch(`/admin/staff/${member.id}`, {
        ...(rolesChanged ? { roles: selected } : {}),
        ...(statusChanged ? { status } : {}),
      });
      toast(`${member.fullName} updated.`);
      onDone();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      title={`Edit ${member.fullName}`}
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-outline-secondary" onClick={onClose}>Cancel</button>
          <button type="submit" form="staff-edit" className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
        </>
      }
    >
      <form id="staff-edit" onSubmit={submit} noValidate>
        {err && <div className="alert alert-danger py-2 small" role="alert">{err}</div>}
        <p className="small text-muted-fb">{member.email}</p>
        <RolePicker roles={roles} value={selected} onChange={setSelected} error={roleErr} />
        {rolesChanged && <p className="small text-warning-emphasis">Saving role changes signs {member.fullName} out of every device.</p>}
        <Field label="Account status" htmlFor="st-status" hint={isSelf ? 'You cannot suspend your own account.' : 'Suspended staff are signed out and cannot sign in.'}>
          <select id="st-status" className="form-select" value={status} onChange={(e) => setStatus(e.target.value as StaffMember['status'])} disabled={isSelf}>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
          </select>
        </Field>
      </form>
    </Modal>
  );
}
