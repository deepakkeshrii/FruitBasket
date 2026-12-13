'use client';

import { Field } from '@/components/common/Feedback';
import { INDIAN_STATES } from '@/lib/constants';

export interface AddressForm {
  label: string;
  fullName: string;
  phone: string;
  line1: string;
  line2: string;
  landmark: string;
  city: string;
  state: string;
  pincode: string;
}

export const emptyAddress = (fullName = '', phone = ''): AddressForm => ({
  label: 'Home',
  fullName,
  phone,
  line1: '',
  line2: '',
  landmark: '',
  city: '',
  state: 'Delhi',
  pincode: '',
});

/** Address inputs shared by checkout and the address book. Errors are keyed like the API's field paths. */
export function AddressFields({
  value,
  onChange,
  errors = {},
  prefix = '',
  idPrefix = 'addr',
  showLabel = true,
}: {
  value: AddressForm;
  onChange: (v: AddressForm) => void;
  errors?: Record<string, string>;
  /** Prefix of API error paths, e.g. "address." at checkout. */
  prefix?: string;
  idPrefix?: string;
  showLabel?: boolean;
}) {
  const set = (k: keyof AddressForm) => (e: { target: { value: string } }) => onChange({ ...value, [k]: e.target.value });
  const err = (k: string) => errors[`${prefix}${k}`];
  const id = (k: string) => `${idPrefix}-${k}`;
  const cls = (k: string) => `form-control ${err(k) ? 'is-invalid' : ''}`;

  return (
    <div className="row gx-3">
      <div className="col-sm-6">
        <Field label="Full name" htmlFor={id('fullName')} error={err('fullName')}>
          <input id={id('fullName')} className={cls('fullName')} value={value.fullName} onChange={set('fullName')} autoComplete="name" required />
        </Field>
      </div>
      <div className="col-sm-6">
        <Field label="Phone" htmlFor={id('phone')} error={err('phone')} hint="10-digit mobile number">
          <input id={id('phone')} className={cls('phone')} value={value.phone} onChange={set('phone')} autoComplete="tel" inputMode="tel" required />
        </Field>
      </div>
      <div className="col-12">
        <Field label="Address line 1" htmlFor={id('line1')} error={err('line1')} hint="House or flat number, building, street">
          <input id={id('line1')} className={cls('line1')} value={value.line1} onChange={set('line1')} autoComplete="address-line1" required />
        </Field>
      </div>
      <div className="col-sm-6">
        <Field label="Address line 2 (optional)" htmlFor={id('line2')} error={err('line2')}>
          <input id={id('line2')} className={cls('line2')} value={value.line2} onChange={set('line2')} autoComplete="address-line2" />
        </Field>
      </div>
      <div className="col-sm-6">
        <Field label="Landmark (optional)" htmlFor={id('landmark')} error={err('landmark')}>
          <input id={id('landmark')} className={cls('landmark')} value={value.landmark} onChange={set('landmark')} />
        </Field>
      </div>
      <div className="col-sm-4">
        <Field label="City" htmlFor={id('city')} error={err('city')}>
          <input id={id('city')} className={cls('city')} value={value.city} onChange={set('city')} autoComplete="address-level2" required />
        </Field>
      </div>
      <div className="col-sm-4">
        <Field label="State" htmlFor={id('state')} error={err('state')}>
          <select id={id('state')} className={`form-select ${err('state') ? 'is-invalid' : ''}`} value={value.state} onChange={set('state')} autoComplete="address-level1">
            {INDIAN_STATES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
      </div>
      <div className="col-sm-4">
        <Field label="PIN code" htmlFor={id('pincode')} error={err('pincode')}>
          <input id={id('pincode')} className={cls('pincode')} value={value.pincode} onChange={set('pincode')} autoComplete="postal-code" inputMode="numeric" maxLength={6} required />
        </Field>
      </div>
      {showLabel && (
        <div className="col-sm-6">
          <Field label="Save as" htmlFor={id('label')} error={err('label')} hint="For example Home or Office">
            <input id={id('label')} className={cls('label')} value={value.label} onChange={set('label')} maxLength={40} />
          </Field>
        </div>
      )}
    </div>
  );
}

/** Converts the form into the API payload (empty optional fields become null). */
export const addressPayload = (a: AddressForm) => ({
  ...a,
  line2: a.line2.trim() || null,
  landmark: a.landmark.trim() || null,
});
